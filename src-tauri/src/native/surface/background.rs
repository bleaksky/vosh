//! The window's side of the layer under the text. It is a view of its own
//! under the text's view, with a surface of its own, and it lives only
//! while the page puts a scene behind the text. The text then draws on
//! nothing and this layer draws the ground, so each draws without the
//! other: a line from the game draws the text alone, and a new map or a
//! change of its light draws this layer alone.
//!
//! The light eases on a timer that runs only while it moves.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use tokio::time::MissedTickBehavior;

use super::platform::BackgroundView;
use super::pointer::{load_f32, CELLS};
use super::{platform, surface_slot, SurfaceHandle, APP, FRAMES};
use crate::native::gpu::background::{scene, Background, Light, Scene};
use crate::native::gpu::style::{glass, theme_bg_rgb, Glass};

/// The view, its surface and what it last drew. The surface goes before
/// the view it draws in.
pub(super) struct Layer {
    surface: wgpu::Surface<'static>,
    config: wgpu::SurfaceConfiguration,
    gpu: Background,
    drawn: Option<Drawn>,
    view: BackgroundView,
}

/// Everything a frame of the layer shows. A frame that would show the
/// same again is not drawn.
struct Drawn {
    scene: Arc<Scene>,
    light: [f32; 2],
    glass: Glass,
    ground: (u8, u8, u8),
    scale: f32,
    size: (u32, u32),
}

impl Drawn {
    // Each float is a copy of one value, so a change is any difference.
    #[allow(clippy::float_cmp)]
    fn same(&self, next: &Drawn) -> bool {
        Arc::ptr_eq(&self.scene, &next.scene)
            && self.light == next.light
            && self.glass == next.glass
            && self.ground == next.ground
            && self.scale == next.scale
            && self.size == next.size
    }
}

struct LightState {
    light: Light,
    /// A timer steps it.
    running: bool,
}

static LIGHT: Mutex<LightState> = Mutex::new(LightState {
    light: Light::OUT,
    running: false,
});

// Coalesces the asks for a frame of this layer alone.
static FRAME_PENDING: AtomicBool = AtomicBool::new(false);
// The layer could not be made, so Vosh stops trying and the text keeps
// its own ground.
static BROKEN: AtomicBool = AtomicBool::new(false);

/// Time between steps, a frame of a 60 Hz display.
const TICK: Duration = Duration::from_micros(16_667);

/// What the text draws with: the glass as it is set, or none of its
/// ground while this layer draws it.
pub(super) fn text_glass(handle: &SurfaceHandle) -> Glass {
    if handle.background.is_some() {
        glass().over_background()
    } else {
        glass()
    }
}

/// Ease the light of the faint and the bright shapes to `to` over `ms`.
pub(crate) fn set_light(to: [f32; 2], ms: f32) {
    let Ok(mut state) = LIGHT.lock() else {
        return;
    };
    state.light = state.light.toward(to, ms, Instant::now());
    if state.running {
        return;
    }
    state.running = true;
    drop(state);
    tauri::async_runtime::spawn(async {
        let mut ticks = tokio::time::interval(TICK);
        ticks.set_missed_tick_behavior(MissedTickBehavior::Delay);
        loop {
            ticks.tick().await;
            request_frame();
            let Ok(mut state) = LIGHT.lock() else {
                break;
            };
            if !state.light.at(Instant::now()).1 {
                state.running = false;
                break;
            }
        }
        // The frame that shows where the light came to rest.
        request_frame();
    });
}

/// Ask for a frame of this layer alone.
fn request_frame() {
    if !FRAMES.active.load(Ordering::Acquire) {
        return;
    }
    let Some(app) = APP.get() else {
        return;
    };
    if FRAME_PENDING.swap(true, Ordering::AcqRel) {
        return;
    }
    let _ = app.run_on_main_thread(|| {
        FRAME_PENDING.store(false, Ordering::Release);
        if let Ok(mut slot) = surface_slot().lock() {
            if let Some(handle) = slot.as_mut().filter(|h| h.background.is_some()) {
                sync(handle);
            }
        }
    });
}

/// Make the layer the page asks for, take away one it no longer does, and
/// draw it when what it shows changed. Runs before each frame of the text,
/// and costs one comparison when nothing changed. Main thread only.
pub(super) fn sync(handle: &mut SurfaceHandle) {
    let Some(scene) = scene() else {
        // The text draws its own ground again in the frame that follows,
        // and its layer takes the theme's color in the same transaction,
        // so the window never shows through.
        handle.background = None;
        return;
    };
    if handle.background.is_none() {
        if BROKEN.load(Ordering::Acquire) {
            return;
        }
        handle.background = Layer::new(handle);
        if handle.background.is_none() {
            BROKEN.store(true, Ordering::Release);
            tracing::warn!("native-surface: no layer for the background");
            return;
        }
    }
    let SurfaceHandle {
        gpu, background, ..
    } = handle;
    let Some(layer) = background.as_mut() else {
        return;
    };
    let empty = scene.faint.is_empty() && scene.bright.is_empty();
    let light = if empty {
        [0.0; 2]
    } else {
        LIGHT
            .lock()
            .map_or([0.0; 2], |state| state.light.at(Instant::now()).0)
    };
    let next = Drawn {
        scene,
        light,
        glass: glass(),
        ground: theme_bg_rgb(),
        scale: load_f32(&CELLS.dpr, 2.0),
        size: (gpu.config.width, gpu.config.height),
    };
    if layer.drawn.as_ref().is_some_and(|d| d.same(&next)) {
        return;
    }
    layer.draw(gpu, next);
}

impl Layer {
    fn new(handle: &SurfaceHandle) -> Option<Layer> {
        let view = BackgroundView::under(&handle.platform)?;
        let surface = view.surface(&handle.gpu.instance)?;
        // The same format as the text's surface, so one pipeline draws the
        // ground of both.
        let config = handle.gpu.config.clone();
        surface.configure(&handle.gpu.device, &config);
        let gpu = Background::new(&handle.gpu.device, config.format);
        Some(Layer {
            surface,
            config,
            gpu,
            drawn: None,
            view,
        })
    }

    fn draw(&mut self, gpu: &super::device::GpuState, next: Drawn) {
        let alpha_mode = if next.glass.ground.is_some() {
            wgpu::CompositeAlphaMode::PostMultiplied
        } else {
            wgpu::CompositeAlphaMode::Opaque
        };
        let (width, height) = next.size;
        if (self.config.width, self.config.height) != next.size
            || self.config.alpha_mode != alpha_mode
        {
            self.config.width = width;
            self.config.height = height;
            self.config.alpha_mode = alpha_mode;
            self.surface.configure(&gpu.device, &self.config);
        }
        platform::fit_background(
            &self.view,
            f64::from(next.scale),
            next.ground,
            next.glass.backdrop_alpha(),
        );
        // A frame that gets no texture leaves `drawn` as it was, so the
        // next one tries again.
        let frame = match self.surface.get_current_texture() {
            Ok(frame) => frame,
            Err(e) => {
                tracing::warn!(error = %e, "native-surface: no texture for the background");
                return;
            }
        };
        let view = frame
            .texture
            .create_view(&wgpu::TextureViewDescriptor::default());
        let mut encoder = gpu
            .device
            .create_command_encoder(&wgpu::CommandEncoderDescriptor { label: None });
        self.gpu.draw(
            &gpu.device,
            &gpu.queue,
            &mut encoder,
            &view,
            &gpu.cell_renderer,
            &next.scene,
            next.light,
            next.glass,
            next.scale,
            [width, height],
        );
        gpu.queue.submit(Some(encoder.finish()));
        frame.present();
        self.drawn = Some(next);
    }
}
