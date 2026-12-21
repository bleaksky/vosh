struct Uniforms { surface_size: vec2<f32>, glow: f32, _pad: f32 };
@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var atlas_tex: texture_2d<f32>;
@group(0) @binding(2) var atlas_samp: sampler;

struct VsOut {
    @builtin(position) pos: vec4<f32>,
    @location(0) uv: vec2<f32>,
    @location(1) color: vec4<f32>,
    // The glyph's slot in the atlas, which the glow samples stay inside.
    @location(2) @interpolate(flat) uv_min: vec2<f32>,
    @location(3) @interpolate(flat) uv_max: vec2<f32>,
};

@vertex
fn vs(
    @builtin(vertex_index) vi: u32,
    @location(0) offset: vec2<f32>,
    @location(1) size: vec2<f32>,
    @location(2) color: vec4<f32>,
    @location(3) uv_min: vec2<f32>,
    @location(4) uv_max: vec2<f32>,
) -> VsOut {
    var corners = array<vec2<f32>, 6>(
        vec2<f32>(0.0, 0.0), vec2<f32>(1.0, 0.0), vec2<f32>(0.0, 1.0),
        vec2<f32>(0.0, 1.0), vec2<f32>(1.0, 0.0), vec2<f32>(1.0, 1.0),
    );
    let corner = corners[vi];
    let px = offset + corner * size;
    let ndc = vec2<f32>(
        px.x / u.surface_size.x * 2.0 - 1.0,
        1.0 - px.y / u.surface_size.y * 2.0,
    );
    var out: VsOut;
    out.pos = vec4<f32>(ndc, 0.0, 1.0);
    out.uv = mix(uv_min, uv_max, corner);
    out.color = color;
    out.uv_min = min(uv_min, uv_max);
    out.uv_max = max(uv_min, uv_max);
    return out;
}

fn lin_to_srgb(c: vec3<f32>) -> vec3<f32> {
    let lo = c * 12.92;
    let hi = 1.055 * pow(c, vec3<f32>(1.0 / 2.4)) - 0.055;
    return select(hi, lo, c <= vec3<f32>(0.0031308));
}

@fragment
fn fs(in: VsOut) -> @location(0) vec4<f32> {
    // Coverage from the atlas (1.0 at the solid texel for fills). Emit the
    // color premultiplied by coverage and sRGB-encoded; the surface is a
    // non-sRGB format so hardware alpha blending composites in gamma space,
    // matching how xterm's canvas renderer antialiases. Premultiplied means
    // a glyph overhanging its cell blends cleanly over the neighbor.
    var cov = textureSampleLevel(atlas_tex, atlas_samp, in.uv, 0.0).r;
    if (u.glow > 0.0) {
        // A soft glow: the coverage around the texel, blurred, raised to
        // the glow's strength. The samples stay inside the glyph's slot,
        // so a neighbor in the atlas never bleeds in, and a fill, whose
        // slot is the solid texel, stays as it is.
        let texel = 1.0 / vec2<f32>(textureDimensions(atlas_tex));
        var halo = 0.0;
        for (var dy = -1; dy <= 1; dy++) {
            for (var dx = -1; dx <= 1; dx++) {
                if (dx == 0 && dy == 0) { continue; }
                let at = clamp(in.uv + vec2<f32>(f32(dx), f32(dy)) * texel, in.uv_min, in.uv_max);
                halo += textureSampleLevel(atlas_tex, atlas_samp, at, 0.0).r;
            }
        }
        var far = array<vec2<f32>, 4>(
            vec2<f32>(2.5, 0.0), vec2<f32>(-2.5, 0.0), vec2<f32>(0.0, 2.5), vec2<f32>(0.0, -2.5),
        );
        for (var i = 0; i < 4; i++) {
            let at = clamp(in.uv + far[i] * texel, in.uv_min, in.uv_max);
            halo += 0.6 * textureSampleLevel(atlas_tex, atlas_samp, at, 0.0).r;
        }
        cov = max(cov, min(1.0, halo / 10.4 * 1.6) * u.glow);
    }
    cov = cov * in.color.a;
    let srgb = lin_to_srgb(in.color.rgb);
    return vec4<f32>(srgb * cov, cov);
}
