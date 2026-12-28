// The shapes of the layer under the text: filled boxes, rings, and marks
// that point up or down, each covered by the share of a pixel it fills,
// the way a browser's canvas draws them.

struct Uniforms {
    surface_size: vec2<f32>,
    // Where the area starts, in device pixels.
    origin: vec2<f32>,
    // Device pixels per CSS pixel.
    scale: f32,
    // Where the drawing fades in from and over how far, in device pixels.
    // A width of 0 is no fade.
    fade_from: f32,
    fade_width: f32,
    _pad: f32,
    // How bright the faint and the bright shapes are.
    light: vec2<f32>,
    _pad2: vec2<f32>,
};
@group(0) @binding(0) var<uniform> u: Uniforms;

struct ShapeOut {
    @builtin(position) pos: vec4<f32>,
    // The shape's box in device pixels: its corner and the one across.
    @location(0) @interpolate(flat) lo: vec2<f32>,
    @location(1) @interpolate(flat) hi: vec2<f32>,
    @location(2) @interpolate(flat) color: vec4<f32>,
    @location(3) @interpolate(flat) kind: f32,
    // How wide a ring is, in device pixels.
    @location(4) @interpolate(flat) ring: f32,
};

@vertex
fn vs(
    @builtin(vertex_index) vi: u32,
    @location(0) offset: vec2<f32>,
    @location(1) size: vec2<f32>,
    // sRGB, with the shape's alpha.
    @location(2) color: vec4<f32>,
    // The kind, 0 a box, 1 a ring, 2 a mark that points up and 3 one that
    // points down, the layer, 0 faint and 1 bright, and how wide a ring
    // is.
    @location(3) detail: vec3<f32>,
) -> ShapeOut {
    var corners = array<vec2<f32>, 6>(
        vec2<f32>(0.0, 0.0), vec2<f32>(1.0, 0.0), vec2<f32>(0.0, 1.0),
        vec2<f32>(0.0, 1.0), vec2<f32>(1.0, 0.0), vec2<f32>(1.0, 1.0),
    );
    let lo = u.origin + offset * u.scale;
    let hi = lo + size * u.scale;
    // The quad takes in every pixel the shape touches.
    let px = mix(floor(lo), ceil(hi), corners[vi]);
    var out: ShapeOut;
    out.pos = vec4<f32>(
        px.x / u.surface_size.x * 2.0 - 1.0,
        1.0 - px.y / u.surface_size.y * 2.0,
        0.0,
        1.0,
    );
    out.lo = lo;
    out.hi = hi;
    let light = select(u.light.x, u.light.y, detail.y > 0.5);
    out.color = vec4<f32>(color.rgb, color.a * light);
    out.kind = detail.x;
    out.ring = detail.z * u.scale;
    return out;
}

// How much of the pixel around `p` lies between `lo` and `hi`.
fn covered(p: f32, lo: f32, hi: f32) -> f32 {
    return clamp(min(hi, p + 0.5) - max(lo, p - 0.5), 0.0, 1.0);
}

// How much of the pixel around `p` the box from `lo` to `hi` fills.
fn box_cover(p: vec2<f32>, lo: vec2<f32>, hi: vec2<f32>) -> f32 {
    return covered(p.x, lo.x, hi.x) * covered(p.y, lo.y, hi.y);
}

@fragment
fn fs(in: ShapeOut) -> @location(0) vec4<f32> {
    let p = in.pos.xy;
    var cov = 0.0;
    if (in.kind < 1.5) {
        cov = box_cover(p, in.lo, in.hi);
        if (in.kind > 0.5) {
            cov = cov - box_cover(p, in.lo + in.ring, in.hi - in.ring);
        }
    } else {
        // How wide the mark is at this height, from a point to its base.
        let tall = in.hi.y - in.lo.y;
        let down = clamp((p.y - in.lo.y) / tall, 0.0, 1.0);
        let share = select(1.0 - down, down, in.kind < 2.5);
        let mid = (in.lo.x + in.hi.x) * 0.5;
        let reach = (in.hi.x - in.lo.x) * 0.5 * share;
        cov = covered(p.y, in.lo.y, in.hi.y) * covered(p.x, mid - reach, mid + reach);
    }
    if (u.fade_width > 0.0) {
        cov = cov * clamp((p.x - u.fade_from) / u.fade_width, 0.0, 1.0);
    }
    let a = in.color.a * cov;
    return vec4<f32>(in.color.rgb * a, a);
}
