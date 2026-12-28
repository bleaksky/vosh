//! The layer under the text. It draws the ground, the shade and what the
//! page puts behind the text, which is the map in thin lines. It has a
//! surface of its own (`surface::background`), so a new map or a change
//! of its light never draws the text again, and a line of text never
//! draws the map again.
//!
//! The page sends a scene, a list of plain shapes worked out in
//! src/terminal/background/mapScene.ts, and apart from it how bright the
//! two parts of it are.

use std::sync::{Arc, Mutex};
use std::time::Instant;

use alacritty_terminal::vte::ansi::Rgb;

use super::frame::CellInstance;
use super::style::{theme_bg, Glass};
use super::{ground_clear, CellRenderer};

const SHADER: &str = include_str!("shaders/background.wgsl");

/// How far the drawing takes to fade in, in CSS px, as `FADE_PX` in
/// mapScene.ts.
const FADE_PX: f32 = 40.0;

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) enum ShapeKind {
    Box,
    /// The ring inside the box's edge, this many CSS px wide.
    Ring(f32),
    /// A mark that points up inside its box.
    Up,
    Down,
}

/// One shape, in CSS px from the corner of its scene's area.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Shape {
    pub rect: [f32; 4],
    pub color: Rgb,
    pub alpha: f32,
    pub kind: ShapeKind,
}

/// What the page puts behind the text.
#[derive(Clone, Debug, PartialEq)]
pub(crate) struct Scene {
    /// The terminal area in the window, in CSS px. Nothing draws outside
    /// it.
    pub area: [f32; 4],
    pub faint: Vec<Shape>,
    pub bright: Vec<Shape>,
    /// Where the drawing fades in from, across the area.
    pub fade_from: Option<f32>,
}

static SCENE: Mutex<Option<Arc<Scene>>> = Mutex::new(None);

/// Put `scene` behind the text, or take the layer away with none.
pub(crate) fn set_scene(scene: Option<Scene>) {
    if let Ok(mut slot) = SCENE.lock() {
        *slot = scene.map(Arc::new);
    }
}

/// The scene behind the text, None while there is no layer.
pub(crate) fn scene() -> Option<Arc<Scene>> {
    SCENE.lock().ok().and_then(|slot| slot.clone())
}

/// How bright the faint and the bright shapes are, 0 to 1 each, and the
/// way there from where they were.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Light {
    from: [f32; 2],
    to: [f32; 2],
    start: Option<Instant>,
    ms: f32,
}

impl Light {
    pub(crate) const OUT: Light = Light {
        from: [0.0; 2],
        to: [0.0; 2],
        start: None,
        ms: 0.0,
    };

    /// Head for `to` over `ms` from what shows at `now`.
    pub(crate) fn toward(self, to: [f32; 2], ms: f32, now: Instant) -> Light {
        Light {
            from: self.at(now).0,
            to: to.map(|v| v.clamp(0.0, 1.0)),
            start: Some(now),
            ms: ms.max(0.0),
        }
    }

    /// What shows at `now`, and whether it is still on its way.
    pub(crate) fn at(self, now: Instant) -> ([f32; 2], bool) {
        let Some(start) = self.start else {
            return (self.to, false);
        };
        let gone = now.saturating_duration_since(start).as_secs_f32() * 1000.0;
        if gone >= self.ms {
            return (self.to, false);
        }
        let t = ease(gone / self.ms);
        let mix = |i: usize| self.from[i] + (self.to[i] - self.from[i]) * t;
        ([mix(0), mix(1)], true)
    }
}

/// The `ease` of a CSS transition, cubic-bezier(0.25, 0.1, 0.25, 1), so
/// the Mac fades as the canvas under xterm does.
fn ease(x: f32) -> f32 {
    if x <= 0.0 {
        return 0.0;
    }
    let bezier = |a: f32, b: f32, t: f32| {
        let u = 1.0 - t;
        3.0 * u * u * t * a + 3.0 * u * t * t * b + t * t * t
    };
    let (mut lo, mut hi) = (0.0f32, 1.0f32);
    for _ in 0..20 {
        let mid = (lo + hi) * 0.5;
        if bezier(0.25, 0.25, mid) < x {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    bezier(0.1, 1.0, (lo + hi) * 0.5)
}

/// One shape on the GPU. `repr(C)` so it maps straight to the buffer.
#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq, bytemuck::Pod, bytemuck::Zeroable)]
struct ShapeInstance {
    offset: [f32; 2],
    size: [f32; 2],
    color: [f32; 4],
    /// The kind, the layer and how wide a ring is.
    detail: [f32; 3],
}

#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct Uniforms {
    surface_size: [f32; 2],
    origin: [f32; 2],
    scale: f32,
    fade_from: f32,
    fade_width: f32,
    _pad: f32,
    light: [f32; 2],
    _pad2: [f32; 2],
}

/// The scene's quads, the faint ones first.
fn shape_instances(scene: &Scene) -> Vec<ShapeInstance> {
    let quad = |shape: &Shape, layer: f32| {
        let [x, y, w, h] = shape.rect;
        let c = |v: u8| f32::from(v) / 255.0;
        ShapeInstance {
            offset: [x, y],
            size: [w, h],
            color: [
                c(shape.color.r),
                c(shape.color.g),
                c(shape.color.b),
                shape.alpha,
            ],
            detail: match shape.kind {
                ShapeKind::Box => [0.0, layer, 0.0],
                ShapeKind::Ring(line) => [1.0, layer, line],
                ShapeKind::Up => [2.0, layer, 0.0],
                ShapeKind::Down => [3.0, layer, 0.0],
            },
        }
    };
    let faint = scene.faint.iter().map(|s| quad(s, 0.0));
    faint
        .chain(scene.bright.iter().map(|s| quad(s, 1.0)))
        .collect()
}

/// Where the scene's area sits in a target `target` big, in whole device
/// pixels, so its lines land on the pixel grid.
fn area_px(area: [f32; 4], scale: f32, target: [u32; 2]) -> [u32; 4] {
    super::snapped_rect(area, scale, target)
}

/// Owns the pipeline and the buffers the layer draws with. The shapes go
/// to the GPU once for each scene, and a frame that only changes the
/// light writes the uniforms alone.
pub(crate) struct Background {
    pipeline: wgpu::RenderPipeline,
    bind_group: wgpu::BindGroup,
    uniform_buffer: wgpu::Buffer,
    shape_buffer: wgpu::Buffer,
    shape_capacity: usize,
    /// The scene the shape buffer holds.
    held: Option<Arc<Scene>>,
    /// The ground and the shade.
    under_buffer: wgpu::Buffer,
}

fn shape_buffer(device: &wgpu::Device, count: usize) -> wgpu::Buffer {
    device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("background-shapes"),
        size: (count * std::mem::size_of::<ShapeInstance>()) as u64,
        usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    })
}

impl Background {
    pub(crate) fn new(device: &wgpu::Device, format: wgpu::TextureFormat) -> Self {
        let uniform_buffer = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("background-uniforms"),
            size: std::mem::size_of::<Uniforms>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let bgl = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("background-bgl"),
            entries: &[wgpu::BindGroupLayoutEntry {
                binding: 0,
                visibility: wgpu::ShaderStages::VERTEX_FRAGMENT,
                ty: wgpu::BindingType::Buffer {
                    ty: wgpu::BufferBindingType::Uniform,
                    has_dynamic_offset: false,
                    min_binding_size: None,
                },
                count: None,
            }],
        });
        let bind_group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("background-bg"),
            layout: &bgl,
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: uniform_buffer.as_entire_binding(),
            }],
        });
        let shader = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("background-shader"),
            source: wgpu::ShaderSource::Wgsl(SHADER.into()),
        });
        let layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("background-pl"),
            bind_group_layouts: &[&bgl],
            push_constant_ranges: &[],
        });
        let over = wgpu::BlendComponent {
            src_factor: wgpu::BlendFactor::One,
            dst_factor: wgpu::BlendFactor::OneMinusSrcAlpha,
            operation: wgpu::BlendOperation::Add,
        };
        let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("background-pipeline"),
            layout: Some(&layout),
            vertex: wgpu::VertexState {
                module: &shader,
                entry_point: "vs",
                buffers: &[wgpu::VertexBufferLayout {
                    array_stride: std::mem::size_of::<ShapeInstance>() as u64,
                    step_mode: wgpu::VertexStepMode::Instance,
                    attributes: &wgpu::vertex_attr_array![
                        0 => Float32x2, 1 => Float32x2, 2 => Float32x4, 3 => Float32x3
                    ],
                }],
                compilation_options: wgpu::PipelineCompilationOptions::default(),
            },
            fragment: Some(wgpu::FragmentState {
                module: &shader,
                entry_point: "fs",
                targets: &[Some(wgpu::ColorTargetState {
                    format,
                    blend: Some(wgpu::BlendState {
                        color: over,
                        alpha: over,
                    }),
                    write_mask: wgpu::ColorWrites::ALL,
                })],
                compilation_options: wgpu::PipelineCompilationOptions::default(),
            }),
            primitive: wgpu::PrimitiveState::default(),
            depth_stencil: None,
            multisample: wgpu::MultisampleState::default(),
            multiview: None,
        });
        let shape_capacity = 1024;
        Self {
            pipeline,
            bind_group,
            uniform_buffer,
            shape_buffer: shape_buffer(device, shape_capacity),
            shape_capacity,
            held: None,
            under_buffer: device.create_buffer(&wgpu::BufferDescriptor {
                label: Some("background-under"),
                size: (2 * std::mem::size_of::<CellInstance>()) as u64,
                usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST,
                mapped_at_creation: false,
            }),
        }
    }

    /// Draw the ground, the shade and `scene` at `light` into `view`, a
    /// target `target` big at `scale` device pixels a CSS pixel. `cells`
    /// lends the pipeline that draws the ground and the shade.
    pub(crate) fn draw(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        encoder: &mut wgpu::CommandEncoder,
        view: &wgpu::TextureView,
        cells: &CellRenderer,
        scene: &Arc<Scene>,
        light: [f32; 2],
        glass: Glass,
        scale: f32,
        target: [u32; 2],
    ) {
        if !self.held.as_ref().is_some_and(|h| Arc::ptr_eq(h, scene)) {
            let shapes = shape_instances(scene);
            if shapes.len() > self.shape_capacity {
                self.shape_capacity = shapes.len().next_power_of_two();
                self.shape_buffer = shape_buffer(device, self.shape_capacity);
            }
            queue.write_buffer(&self.shape_buffer, 0, bytemuck::cast_slice(&shapes));
            self.held = Some(scene.clone());
        }
        let count = (scene.faint.len() + scene.bright.len()) as u32;
        let [x, y, w, h] = area_px(scene.area, scale, target);
        queue.write_buffer(
            &self.uniform_buffer,
            0,
            bytemuck::bytes_of(&Uniforms {
                surface_size: target.map(|v| v as f32),
                origin: [x as f32, y as f32],
                scale,
                fade_from: x as f32 + scene.fade_from.unwrap_or(0.0) * scale,
                fade_width: if scene.fade_from.is_some() {
                    FADE_PX * scale
                } else {
                    0.0
                },
                _pad: 0.0,
                light,
                _pad2: [0.0; 2],
            }),
        );
        let mut quads = Vec::with_capacity(2);
        let under = cells.lay_under(queue, &mut quads, glass, scale, target);
        if !quads.is_empty() {
            queue.write_buffer(&self.under_buffer, 0, bytemuck::cast_slice(&quads));
        }
        let bg = theme_bg();
        let mut rpass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("background-pass"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view,
                resolve_target: None,
                ops: wgpu::Operations {
                    load: wgpu::LoadOp::Clear(ground_clear(
                        (bg.r, bg.g, bg.b),
                        glass.backdrop_alpha(),
                    )),
                    store: wgpu::StoreOp::Store,
                },
            })],
            depth_stencil_attachment: None,
            timestamp_writes: None,
            occlusion_query_set: None,
        });
        rpass.set_vertex_buffer(0, self.under_buffer.slice(..));
        cells.draw_under(&mut rpass, &under);
        if count == 0 || light.iter().all(|v| *v <= 0.0) {
            return;
        }
        rpass.set_pipeline(&self.pipeline);
        rpass.set_bind_group(0, &self.bind_group, &[]);
        rpass.set_viewport(0.0, 0.0, target[0] as f32, target[1] as f32, 0.0, 1.0);
        rpass.set_scissor_rect(x, y, w, h);
        rpass.set_vertex_buffer(0, self.shape_buffer.slice(..));
        rpass.draw(0..6, 0..count);
    }
}

#[cfg(test)]
#[allow(clippy::float_cmp)]
mod tests {
    use super::*;
    use std::time::Duration;

    const INK: Rgb = Rgb {
        r: 200,
        g: 100,
        b: 50,
    };

    fn shape(rect: [f32; 4], kind: ShapeKind) -> Shape {
        Shape {
            rect,
            color: INK,
            alpha: 1.0,
            kind,
        }
    }

    /// The layer's pixels in a target 80 by 60 at `scale`, on the solid
    /// ground, or None without a GPU.
    fn pixels(scene: Scene, light: [f32; 2], scale: f32, glass: Glass) -> Option<Vec<[u8; 4]>> {
        pixels_of(scene, light, scale, glass, 80, 60)
    }

    fn pixels_of(
        scene: Scene,
        light: [f32; 2],
        scale: f32,
        glass: Glass,
        w: u32,
        h: u32,
    ) -> Option<Vec<[u8; 4]>> {
        let instance = wgpu::Instance::new(wgpu::InstanceDescriptor::default());
        let adapter =
            pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions::default()))?;
        let (device, queue) =
            pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor::default(), None))
                .ok()?;
        let format = wgpu::TextureFormat::Rgba8Unorm;
        super::super::tests::hand_in_bundled_jetbrains();
        let cells = CellRenderer::new(
            &device,
            &queue,
            format,
            "JetBrainsMono Bundled",
            12.0,
            None,
            None,
        )?;
        let target = device.create_texture(&wgpu::TextureDescriptor {
            label: None,
            size: wgpu::Extent3d {
                width: w,
                height: h,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
            view_formats: &[],
        });
        let view = target.create_view(&wgpu::TextureViewDescriptor::default());
        let mut encoder = device.create_command_encoder(&wgpu::CommandEncoderDescriptor::default());
        Background::new(&device, format).draw(
            &device,
            &queue,
            &mut encoder,
            &view,
            &cells,
            &Arc::new(scene),
            light,
            glass,
            scale,
            [w, h],
        );
        let row = (w * 4).div_ceil(256) * 256;
        let buffer = device.create_buffer(&wgpu::BufferDescriptor {
            label: None,
            size: u64::from(row * h),
            usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
            mapped_at_creation: false,
        });
        encoder.copy_texture_to_buffer(
            target.as_image_copy(),
            wgpu::ImageCopyBuffer {
                buffer: &buffer,
                layout: wgpu::ImageDataLayout {
                    offset: 0,
                    bytes_per_row: Some(row),
                    rows_per_image: Some(h),
                },
            },
            target.size(),
        );
        queue.submit(Some(encoder.finish()));
        buffer.slice(..).map_async(wgpu::MapMode::Read, |_| {});
        device.poll(wgpu::Maintain::Wait);
        let mapped = buffer.slice(..).get_mapped_range();
        let mut out = Vec::new();
        for line in mapped.chunks_exact(row as usize) {
            for px in line[..(w * 4) as usize].chunks_exact(4) {
                out.push([px[0], px[1], px[2], px[3]]);
            }
        }
        Some(out)
    }

    fn near(got: [u8; 4], want: [f32; 4]) -> bool {
        got.iter()
            .zip(want)
            .all(|(g, w)| (f32::from(*g) - w).abs() <= 1.5)
    }

    /// `share` of the ink over the theme's ground.
    fn inked(share: f32) -> [f32; 4] {
        let bg = theme_bg();
        let mix = |i: u8, g: u8| f32::from(g) + (f32::from(i) - f32::from(g)) * share;
        [mix(INK.r, bg.r), mix(INK.g, bg.g), mix(INK.b, bg.b), 255.0]
    }

    #[test]
    fn a_box_fills_its_share_of_each_pixel_inside_its_area_at_its_light() {
        // The area starts at 10, 5 in CSS px and the target has 2 device
        // pixels to each. The faint box covers 1.5 pixels across.
        let scene = Scene {
            area: [10.0, 5.0, 20.0, 20.0],
            faint: vec![shape([2.0, 2.0, 0.75, 4.0], ShapeKind::Box)],
            bright: vec![shape([15.0, 2.0, 30.0, 4.0], ShapeKind::Box)],
            fade_from: None,
        };
        let Some(px) = pixels(scene, [0.5, 1.0], 2.0, Glass::SOLID) else {
            return;
        };
        let at = |x: usize, y: usize| px[y * 80 + x];
        assert!(near(at(24, 16), inked(0.5)), "{:?}", at(24, 16));
        assert!(near(at(25, 16), inked(0.25)), "{:?}", at(25, 16));
        assert!(near(at(26, 16), inked(0.0)), "{:?}", at(26, 16));
        assert!(near(at(55, 16), inked(1.0)), "{:?}", at(55, 16));
        // The area ends at 60, and the box goes on past it.
        assert!(near(at(60, 16), inked(0.0)), "{:?}", at(60, 16));
        assert!(near(at(24, 13), inked(0.0)), "{:?}", at(24, 13));
    }

    #[test]
    fn a_ring_draws_the_edge_of_its_box_and_leaves_the_middle() {
        let scene = Scene {
            area: [0.0, 0.0, 80.0, 60.0],
            faint: vec![shape([10.0, 10.0, 20.0, 20.0], ShapeKind::Ring(1.5))],
            bright: Vec::new(),
            fade_from: None,
        };
        let Some(px) = pixels(scene, [1.0, 1.0], 1.0, Glass::SOLID) else {
            return;
        };
        let at = |x: usize, y: usize| px[y * 80 + x];
        for (x, y, share) in [
            (10, 10, 1.0),
            (10, 20, 1.0),
            (11, 20, 0.5),
            (11, 11, 0.75),
            (12, 20, 0.0),
            (29, 20, 1.0),
            (30, 20, 0.0),
        ] {
            assert!(near(at(x, y), inked(share)), "{x},{y}: {:?}", at(x, y));
        }
    }

    #[test]
    fn the_drawing_fades_in_from_where_it_starts() {
        let scene = Scene {
            area: [0.0, 0.0, 80.0, 60.0],
            faint: vec![shape([0.0, 0.0, 80.0, 60.0], ShapeKind::Box)],
            bright: Vec::new(),
            fade_from: Some(20.0),
        };
        let Some(px) = pixels(scene, [1.0, 1.0], 1.0, Glass::SOLID) else {
            return;
        };
        let at = |x: usize| px[30 * 80 + x];
        assert!(near(at(10), inked(0.0)), "{:?}", at(10));
        assert!(near(at(40), inked(20.5 / 40.0)), "{:?}", at(40));
        assert!(near(at(70), inked(1.0)), "{:?}", at(70));
    }

    #[test]
    fn a_mark_is_wide_at_its_base_and_comes_to_a_point() {
        for (kind, base, point) in [(ShapeKind::Up, 37, 21), (ShapeKind::Down, 21, 37)] {
            let scene = Scene {
                area: [0.0, 0.0, 80.0, 60.0],
                faint: vec![shape([20.0, 20.0, 30.0, 19.0], kind)],
                bright: Vec::new(),
                fade_from: None,
            };
            let Some(px) = pixels(scene, [1.0, 1.0], 1.0, Glass::SOLID) else {
                return;
            };
            let lit = |y: usize| (0..80).filter(|x| near(px[y * 80 + x], inked(1.0))).count();
            assert!(lit(base) >= 25, "{kind:?} base {}", lit(base));
            assert!(lit(point) <= 4, "{kind:?} point {}", lit(point));
        }
    }

    #[test]
    fn the_layer_draws_the_glass_ground_the_text_leaves_out() {
        let glass = Glass {
            ground: Some(super::super::style::Ground {
                alpha: 0.5,
                rect: [0.0, 0.0, 40.0, 60.0],
            }),
            ..Glass::SOLID
        };
        let scene = Scene {
            area: [0.0, 0.0, 80.0, 60.0],
            faint: Vec::new(),
            bright: Vec::new(),
            fade_from: None,
        };
        let Some(px) = pixels(scene, [0.0, 0.0], 1.0, glass) else {
            return;
        };
        assert!(px[30 * 80 + 10][3].abs_diff(128) <= 1);
        assert_eq!(px[30 * 80 + 60], [0, 0, 0, 0]);
        // The text then draws neither, on a clear ground.
        let text = glass.over_background();
        assert_eq!((text.ground, text.shade), (None, None));
        assert!(text.clears_ground());
        assert_eq!(text.backdrop_alpha(), 0.0);
        assert_eq!(text.band, glass.band);
    }

    #[test]
    fn the_light_eases_from_what_shows_to_where_it_goes() {
        let start = Instant::now();
        let later = |ms: u64| start + Duration::from_millis(ms);
        let up = Light::OUT.toward([0.6, 0.9], 500.0, start);
        assert_eq!(up.at(start), ([0.0, 0.0], true));
        let (half, moving) = up.at(later(250));
        assert!(moving);
        // The CSS ease is at 80 percent half way through.
        assert!((half[0] - 0.6 * 0.8024).abs() < 0.002, "{half:?}");
        assert_eq!(up.at(later(500)), ([0.6, 0.9], false));
        // A new target starts from what shows, not from the old target.
        let down = up.toward([0.0, 0.0], 500.0, later(250));
        assert_eq!(down.at(later(250)).0, half);
        // No time to ease, as with reduced motion, goes there at once.
        let at_once = up.toward([0.3, 0.45], 0.0, later(600));
        assert_eq!(at_once.at(later(600)), ([0.3, 0.45], false));
    }
}
