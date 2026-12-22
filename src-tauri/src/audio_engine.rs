use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::VecDeque;
use std::f32::consts::PI;
use std::fs::File;
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::{DecoderOptions, CODEC_TYPE_NULL};
use symphonia::core::errors::Error as SymphoniaError;
use symphonia::core::formats::FormatOptions;
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use symphonia::core::probe::Hint;

pub const EQ_BANDS: [f32; 10] = [
    31.0, 62.0, 125.0, 250.0, 500.0, 1000.0, 2000.0, 4000.0, 8000.0, 16000.0,
];

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AudioDeviceInfo {
    pub name: String,
    pub is_default: bool,
    pub default_sample_rate: u32,
    pub channels: u16,
    pub exclusive_note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlaybackState {
    pub path: Option<String>,
    pub playing: bool,
    pub paused: bool,
    pub position_sec: f64,
    pub duration_sec: f64,
    pub seekable: bool,
    pub sample_rate: u32,
    pub channels: u16,
    pub codec_name: String,
    pub volume: f32,
    pub muted: bool,
    pub speed: f32,
    pub ab_start: Option<f64>,
    pub ab_end: Option<f64>,
    pub eq_enabled: bool,
    pub eq_gains: [f32; 10],
    pub normalize_enabled: bool,
    pub vinyl_noise_enabled: bool,
    pub output_device: String,
    pub wasapi_mode: String,
    pub bit_exact_status: String,
    pub vu_left: f32,
    pub vu_right: f32,
    pub bass_level: f32,
    pub spectrum_bands: [f32; 16],
    pub track_ended: bool,
    pub gapless_switched: bool,
    pub last_error: Option<String>,
    pub open_to_sound_ms: Option<f64>,
}

impl Default for PlaybackState {
    fn default() -> Self {
        Self {
            path: None,
            playing: false,
            paused: false,
            position_sec: 0.0,
            duration_sec: 0.0,
            seekable: false,
            sample_rate: 44100,
            channels: 2,
            codec_name: String::new(),
            volume: 0.8,
            muted: false,
            speed: 1.0,
            ab_start: None,
            ab_end: None,
            eq_enabled: false,
            eq_gains: [0.0; 10],
            normalize_enabled: false,
            vinyl_noise_enabled: false,
            output_device: "기본 장치".to_string(),
            wasapi_mode: "WASAPI 공유 모드".to_string(),
            bit_exact_status: "미검증 (공유 믹서 경유)".to_string(),
            vu_left: 0.0,
            vu_right: 0.0,
            bass_level: 0.0,
            spectrum_bands: [0.0; 16],
            track_ended: false,
            gapless_switched: false,
            last_error: None,
            open_to_sound_ms: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DecodedAudio {
    pub path: String,
    pub samples: Vec<f32>, // interleaved stereo (L, R)
    pub sample_rate: u32,
    pub channels: u16,
    pub duration_sec: f64,
    pub seekable: bool,
    pub codec_name: String,
    pub rms_gain: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AudioVerifyReport {
    pub path: String,
    pub codec_name: String,
    pub sample_rate: u32,
    pub channels: u16,
    pub total_frames: usize,
    pub duration_sec: f64,
    pub left_rms_db: f64,
    pub right_rms_db: f64,
    pub peak_linear: f32,
    pub pcm_i16_sha256: String,
    pub decode_ms: f64,
}

#[derive(Clone)]
struct BiquadFilter {
    b0: f32,
    b1: f32,
    b2: f32,
    a1: f32,
    a2: f32,
    z1_l: f32,
    z2_l: f32,
    z1_r: f32,
    z2_r: f32,
}

impl BiquadFilter {
    fn peaking(sample_rate: f32, freq: f32, q: f32, gain_db: f32) -> Self {
        let a = 10.0_f32.powf(gain_db / 40.0);
        let omega = 2.0 * PI * (freq.min(sample_rate * 0.45)) / sample_rate;
        let sin_w = omega.sin();
        let cos_w = omega.cos();
        let alpha = sin_w / (2.0 * q);

        let b0 = 1.0 + alpha * a;
        let b1 = -2.0 * cos_w;
        let b2 = 1.0 - alpha * a;
        let a0 = 1.0 + alpha / a;
        let a1 = -2.0 * cos_w;
        let a2 = 1.0 - alpha / a;

        Self {
            b0: b0 / a0,
            b1: b1 / a0,
            b2: b2 / a0,
            a1: a1 / a0,
            a2: a2 / a0,
            z1_l: 0.0,
            z2_l: 0.0,
            z1_r: 0.0,
            z2_r: 0.0,
        }
    }

    #[inline]
    fn process_stereo(&mut self, l: f32, r: f32) -> (f32, f32) {
        let out_l = self.b0 * l + self.z1_l;
        self.z1_l = self.b1 * l - self.a1 * out_l + self.z2_l;
        self.z2_l = self.b2 * l - self.a2 * out_l;

        let out_r = self.b0 * r + self.z1_r;
        self.z1_r = self.b1 * r - self.a1 * out_r + self.z2_r;
        self.z2_r = self.b2 * r - self.a2 * out_r;

        (out_l, out_r)
    }
}

struct SharedAudioCore {
    current: Option<Arc<DecodedAudio>>,
    next_preloaded: Option<Arc<DecodedAudio>>,
    frame_cursor: f64, // in source frames
    playing: bool,
    paused: bool,
    volume: f32,
    muted: bool,
    speed: f32,
    ab_start: Option<f64>,
    ab_end: Option<f64>,
    eq_enabled: bool,
    eq_gains: [f32; 10],
    eq_filters: Vec<BiquadFilter>,
    eq_sr: u32,
    normalize_enabled: bool,
    vinyl_noise_enabled: bool,
    noise_seed: u32,
    vu_left: f32,
    vu_right: f32,
    track_ended: bool,
    gapless_switched: bool,
    output_device_name: String,
    wasapi_mode: String,
    last_error: Option<String>,
    open_to_sound_ms: Option<f64>,
    pending_first_sound: Option<Instant>,
    device_disconnected: bool,
    requested_device: Option<String>,
    wasapi_exclusive_requested: bool,
    stream_generation: u64,
}

impl SharedAudioCore {
    fn new() -> Self {
        Self {
            current: None,
            next_preloaded: None,
            frame_cursor: 0.0,
            playing: false,
            paused: false,
            volume: 0.8,
            muted: false,
            speed: 1.0,
            ab_start: None,
            ab_end: None,
            eq_enabled: false,
            eq_gains: [0.0; 10],
            eq_filters: Vec::new(),
            eq_sr: 48000,
            normalize_enabled: false,
            vinyl_noise_enabled: false,
            noise_seed: 0x1234_5678,
            vu_left: 0.0,
            vu_right: 0.0,
            track_ended: false,
            gapless_switched: false,
            output_device_name: "기본 장치".to_string(),
            wasapi_mode: "WASAPI 공유 모드".to_string(),
            last_error: None,
            open_to_sound_ms: None,
            pending_first_sound: None,
            device_disconnected: false,
            requested_device: None,
            wasapi_exclusive_requested: false,
            stream_generation: 0,
        }
    }

    fn rebuild_eq(&mut self, sr: u32) {
        self.eq_sr = sr.max(8000);
        self.eq_filters = EQ_BANDS
            .iter()
            .zip(self.eq_gains.iter())
            .map(|(&freq, &gain)| BiquadFilter::peaking(self.eq_sr as f32, freq, 1.4, gain))
            .collect();
    }

    #[inline]
    fn next_rand(&mut self) -> f32 {
        // xorshift32
        let mut x = self.noise_seed;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        self.noise_seed = x;
        (x as f32 / u32::MAX as f32) * 2.0 - 1.0
    }
}

pub struct AudioEngine {
    core: Arc<Mutex<SharedAudioCore>>,
    stream_cmd_tx: Mutex<std::sync::mpsc::Sender<StreamCmd>>,
}

enum StreamCmd {
    RebuildOutput,
}

impl AudioEngine {
    pub fn new() -> Self {
        let core = Arc::new(Mutex::new(SharedAudioCore::new()));
        let (tx, rx) = std::sync::mpsc::channel::<StreamCmd>();

        let thread_core = Arc::clone(&core);
        thread::spawn(move || {
            let mut active_stream: Option<cpal::Stream> = build_output_stream(Arc::clone(&thread_core)).ok();
            loop {
                match rx.recv_timeout(Duration::from_millis(800)) {
                    Ok(StreamCmd::RebuildOutput) => {
                        drop(active_stream.take());
                        active_stream = build_output_stream(Arc::clone(&thread_core)).ok();
                    }
                    Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {
                        let needs_reconnect = {
                            let mut c = thread_core.lock().unwrap();
                            if c.device_disconnected {
                                c.device_disconnected = false;
                                true
                            } else {
                                active_stream.is_none() && c.playing
                            }
                        };
                        if needs_reconnect {
                            drop(active_stream.take());
                            active_stream = build_output_stream(Arc::clone(&thread_core)).ok();
                        }
                    }
                    Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => break,
                }
            }
        });

        Self {
            core,
            stream_cmd_tx: Mutex::new(tx),
        }
    }

    pub fn list_output_devices(&self) -> Vec<AudioDeviceInfo> {
        let host = cpal::default_host();
        let default_name = host
            .default_output_device()
            .and_then(|d| d.name().ok())
            .unwrap_or_default();
        let mut out = Vec::new();
        if let Ok(devices) = host.output_devices() {
            for dev in devices {
                if let Ok(name) = dev.name() {
                    let (sr, ch) = dev
                        .default_output_config()
                        .map(|c| (c.sample_rate().0, c.channels()))
                        .unwrap_or((48000, 2));
                    out.push(AudioDeviceInfo {
                        is_default: name == default_name,
                        name,
                        default_sample_rate: sr,
                        channels: ch,
                        exclusive_note: "WASAPI 공유 모드 기본 지원 (독점 모드는 장치 호환 시 검토)".to_string(),
                    });
                }
            }
        }
        out
    }

    pub fn set_output_device(&self, device_name: Option<String>, wasapi_exclusive: bool) -> Result<String, String> {
        {
            let mut c = self.core.lock().unwrap();
            c.requested_device = device_name;
            c.wasapi_exclusive_requested = wasapi_exclusive;
            if wasapi_exclusive {
                c.wasapi_mode = "WASAPI 공유 모드 (독점 모드 미호환/폴백 안내)".to_string();
            } else {
                c.wasapi_mode = "WASAPI 공유 모드".to_string();
            }
        }
        let _ = self.stream_cmd_tx.lock().unwrap().send(StreamCmd::RebuildOutput);
        thread::sleep(Duration::from_millis(80));
        let c = self.core.lock().unwrap();
        Ok(format!("{} / {}", c.output_device_name, c.wasapi_mode))
    }

    pub fn load_and_play(&self, path: &str, start_pos_sec: f64, autoplay: bool) -> Result<PlaybackState, String> {
        let started = Instant::now();
        let decoded = decode_audio_file(path)?;
        let arc_decoded = Arc::new(decoded);
        {
            let mut c = self.core.lock().unwrap();
            let frame_pos = (start_pos_sec.max(0.0) * arc_decoded.sample_rate as f64)
                .min((arc_decoded.samples.len() / 2) as f64);
            c.current = Some(arc_decoded);
            c.frame_cursor = frame_pos;
            c.playing = autoplay;
            c.paused = !autoplay;
            c.track_ended = false;
            c.gapless_switched = false;
            c.ab_start = None;
            c.ab_end = None;
            c.last_error = None;
            c.pending_first_sound = if autoplay { Some(started) } else { None };
            if !autoplay {
                c.open_to_sound_ms = None;
            }
        }
        Ok(self.get_state())
    }

    pub fn preload_next(&self, path: Option<&str>) {
        let core_clone = Arc::clone(&self.core);
        match path {
            Some(p) => {
                let p_owned = p.to_string();
                thread::spawn(move || {
                    if let Ok(dec) = decode_audio_file(&p_owned) {
                        let mut c = core_clone.lock().unwrap();
                        c.next_preloaded = Some(Arc::new(dec));
                    }
                });
            }
            None => {
                let mut c = self.core.lock().unwrap();
                c.next_preloaded = None;
            }
        }
    }

    pub fn play(&self) -> PlaybackState {
        let mut c = self.core.lock().unwrap();
        if c.current.is_some() {
            if c.track_ended {
                c.frame_cursor = 0.0;
                c.track_ended = false;
            }
            c.playing = true;
            c.paused = false;
        }
        drop(c);
        self.get_state()
    }

    pub fn pause(&self) -> PlaybackState {
        let mut c = self.core.lock().unwrap();
        c.playing = false;
        c.paused = c.current.is_some();
        c.vu_left = 0.0;
        c.vu_right = 0.0;
        drop(c);
        self.get_state()
    }

    pub fn stop(&self) -> PlaybackState {
        let mut c = self.core.lock().unwrap();
        c.playing = false;
        c.paused = false;
        c.frame_cursor = 0.0;
        c.track_ended = false;
        c.vu_left = 0.0;
        c.vu_right = 0.0;
        drop(c);
        self.get_state()
    }

    pub fn seek(&self, sec: f64) -> Result<PlaybackState, String> {
        {
            let mut c = self.core.lock().unwrap();
            let cur = c.current.as_ref().ok_or("재생 중인 곡이 없습니다.")?;
            if !cur.seekable {
                return Err("탐색할 수 없는 음원입니다.".to_string());
            }
            let max_frames = (cur.samples.len() / 2) as f64;
            let clamped = (sec.max(0.0) * cur.sample_rate as f64).min(max_frames);
            c.frame_cursor = clamped;
            c.track_ended = false;
        }
        Ok(self.get_state())
    }

    pub fn set_volume(&self, volume: f32) -> PlaybackState {
        let mut c = self.core.lock().unwrap();
        c.volume = volume.clamp(0.0, 1.0);
        drop(c);
        self.get_state()
    }

    pub fn set_muted(&self, muted: bool) -> PlaybackState {
        let mut c = self.core.lock().unwrap();
        c.muted = muted;
        drop(c);
        self.get_state()
    }

    pub fn set_speed(&self, speed: f32) -> PlaybackState {
        let mut c = self.core.lock().unwrap();
        c.speed = speed.clamp(0.5, 2.0);
        drop(c);
        self.get_state()
    }

    pub fn set_ab_repeat(&self, start: Option<f64>, end: Option<f64>) -> PlaybackState {
        let mut c = self.core.lock().unwrap();
        c.ab_start = start;
        c.ab_end = end;
        drop(c);
        self.get_state()
    }

    pub fn set_dsp(
        &self,
        eq_enabled: bool,
        eq_gains: [f32; 10],
        normalize_enabled: bool,
        vinyl_noise_enabled: bool,
    ) -> PlaybackState {
        let mut c = self.core.lock().unwrap();
        c.eq_enabled = eq_enabled;
        c.eq_gains = eq_gains;
        c.normalize_enabled = normalize_enabled;
        c.vinyl_noise_enabled = vinyl_noise_enabled;
        let sr = c.eq_sr;
        c.rebuild_eq(sr);
        drop(c);
        self.get_state()
    }

    pub fn ack_gapless_and_end(&self) {
        let mut c = self.core.lock().unwrap();
        c.gapless_switched = false;
        c.track_ended = false;
    }

    pub fn get_state(&self) -> PlaybackState {
        let c = self.core.lock().unwrap();
        let (path, duration_sec, seekable, sample_rate, channels, codec_name, pos_sec) =
            if let Some(cur) = &c.current {
                let pos = c.frame_cursor / cur.sample_rate.max(1) as f64;
                (
                    Some(cur.path.clone()),
                    cur.duration_sec,
                    cur.seekable,
                    cur.sample_rate,
                    cur.channels,
                    cur.codec_name.clone(),
                    pos.min(cur.duration_sec),
                )
            } else {
                (None, 0.0, false, 44100, 2, String::new(), 0.0)
            };

        let dsp_off = !c.eq_enabled
            && !c.normalize_enabled
            && !c.vinyl_noise_enabled
            && (c.speed - 1.0).abs() < 0.001;
        let bit_exact_status = if !dsp_off {
            "DSP 적용 중 (원본 신호 변형)"
        } else {
            "DSP 꺼짐 (Windows WASAPI 공유 믹서 출력 · 비트-일치 미보장)"
        };

        // 실제 재생 중인 PCM 오디오 버퍼에서 16밴드 실시간 주파수 스펙트럼과 저음(Bass) 강도 계산 (Goertzel DFT)
        let mut spectrum_bands = [0.0f32; 16];
        let mut bass_level = 0.0f32;
        if c.playing && !c.muted {
            if let Some(cur) = &c.current {
                let total_frames = cur.samples.len() / 2;
                let win_len = 256usize;
                if total_frames >= win_len {
                    let start = (c.frame_cursor as usize).min(total_frames - win_len);
                    let sr = cur.sample_rate.max(8000) as f32;
                    let gain = (c.volume * if c.normalize_enabled { cur.rms_gain } else { 1.0 }).clamp(0.0, 2.0);
                    const FREQS: [f32; 16] = [
                        45.0, 70.0, 110.0, 165.0, 250.0, 380.0, 560.0, 840.0,
                        1250.0, 1850.0, 2750.0, 4100.0, 6000.0, 8800.0, 11500.0, 14500.0,
                    ];
                    let mut mono = [0.0f32; 256];
                    for i in 0..win_len {
                        let idx = (start + i) * 2;
                        let hann = 0.5 * (1.0 - (2.0 * PI * i as f32 / (win_len - 1) as f32).cos());
                        mono[i] = 0.5 * (cur.samples[idx] + cur.samples[idx + 1]) * gain * hann;
                    }
                    for (bi, &freq) in FREQS.iter().enumerate() {
                        if freq >= sr * 0.48 {
                            continue;
                        }
                        let omega = 2.0 * PI * freq / sr;
                        let coeff = 2.0 * omega.cos();
                        let (mut q1, mut q2) = (0.0f32, 0.0f32);
                        for &s in &mono {
                            let q0 = coeff * q1 - q2 + s;
                            q2 = q1;
                            q1 = q0;
                        }
                        let mag = (q1 * q1 + q2 * q2 - q1 * q2 * coeff).max(0.0).sqrt() / (win_len as f32 * 0.28);
                        // 고역대 감쇠 보정 및 0..1 정규화
                        let tilt = 1.0 + (bi as f32) * 0.14;
                        spectrum_bands[bi] = (mag * tilt).powf(0.68).clamp(0.0, 1.0);
                    }
                    bass_level = ((spectrum_bands[0] + spectrum_bands[1] + spectrum_bands[2]) / 3.0).clamp(0.0, 1.0);
                }
            }
        }

        PlaybackState {
            path,
            playing: c.playing,
            paused: c.paused,
            position_sec: pos_sec,
            duration_sec,
            seekable,
            sample_rate,
            channels,
            codec_name,
            volume: c.volume,
            muted: c.muted,
            speed: c.speed,
            ab_start: c.ab_start,
            ab_end: c.ab_end,
            eq_enabled: c.eq_enabled,
            eq_gains: c.eq_gains,
            normalize_enabled: c.normalize_enabled,
            vinyl_noise_enabled: c.vinyl_noise_enabled,
            output_device: c.output_device_name.clone(),
            wasapi_mode: c.wasapi_mode.clone(),
            bit_exact_status: bit_exact_status.to_string(),
            vu_left: c.vu_left,
            vu_right: c.vu_right,
            bass_level,
            spectrum_bands,
            track_ended: c.track_ended,
            gapless_switched: c.gapless_switched,
            last_error: c.last_error.clone(),
            open_to_sound_ms: c.open_to_sound_ms,
        }
    }
}

fn build_output_stream(core: Arc<Mutex<SharedAudioCore>>) -> Result<cpal::Stream, String> {
    let host = cpal::default_host();
    let requested = core.lock().unwrap().requested_device.clone();

    let device = if let Some(ref target_name) = requested {
        host.output_devices()
            .ok()
            .and_then(|mut devs| devs.find(|d| d.name().ok().as_deref() == Some(target_name.as_str())))
            .or_else(|| host.default_output_device())
    } else {
        host.default_output_device()
    }
    .ok_or_else(|| "사용 가능한 오디오 출력 장치를 찾을 수 없습니다.".to_string())?;

    let dev_name = device.name().unwrap_or_else(|_| "기본 장치".to_string());
    let default_cfg = device
        .default_output_config()
        .map_err(|e| format!("출력 장치 설정 읽기 실패: {}", e))?;

    let out_sr = default_cfg.sample_rate().0;
    let out_ch = default_cfg.channels() as usize;

    {
        let mut c = core.lock().unwrap();
        c.output_device_name = dev_name;
        c.rebuild_eq(out_sr);
        c.stream_generation += 1;
        c.last_error = None;
    }

    let err_core = Arc::clone(&core);
    let err_fn = move |err| {
        let mut c = err_core.lock().unwrap();
        c.device_disconnected = true;
        c.last_error = Some(format!("오디오 장치 오류(재연결 시도 중): {}", err));
    };

    let config: cpal::StreamConfig = default_cfg.into();
    let cb_core = Arc::clone(&core);
    let stream = device
        .build_output_stream(
            &config,
            move |data: &mut [f32], _| {
                fill_audio_buffer(&cb_core, data, out_sr, out_ch);
            },
            err_fn,
            None,
        )
        .map_err(|e| format!("오디오 스트림 생성 실패: {}", e))?;

    stream
        .play()
        .map_err(|e| format!("오디오 스트림 시작 실패: {}", e))?;
    Ok(stream)
}

fn fill_audio_buffer(core: &Arc<Mutex<SharedAudioCore>>, data: &mut [f32], out_sr: u32, out_ch: usize) {
    let Ok(mut c) = core.try_lock() else {
        data.fill(0.0);
        return;
    };

    if !c.playing || c.current.is_none() {
        data.fill(0.0);
        c.vu_left *= 0.85;
        c.vu_right *= 0.85;
        return;
    }

    if let Some(started) = c.pending_first_sound.take() {
        c.open_to_sound_ms = Some(started.elapsed().as_secs_f64() * 1000.0);
    }

    let gain = if c.muted { 0.0 } else { c.volume };
    let speed = c.speed as f64;
    let eq_on = c.eq_enabled && !c.eq_filters.is_empty();
    let norm_on = c.normalize_enabled;
    let vinyl_on = c.vinyl_noise_enabled;

    let mut peak_l: f32 = 0.0;
    let mut peak_r: f32 = 0.0;

    let frames = data.len() / out_ch.max(1);
    for f in 0..frames {
        let cur_arc = c.current.clone();
        let (mut l, mut r) = if let Some(cur) = cur_arc {
            let total_frames = cur.samples.len() / 2;
            if total_frames == 0 {
                (0.0, 0.0)
            } else {
                // Check A-B repeat
                if let (Some(a), Some(b)) = (c.ab_start, c.ab_end) {
                    if b > a {
                        let cur_sec = c.frame_cursor / cur.sample_rate as f64;
                        if cur_sec >= b {
                            c.frame_cursor = (a * cur.sample_rate as f64).max(0.0);
                        }
                    }
                }

                let idx = c.frame_cursor as usize;
                if idx >= total_frames {
                    // Track finished — attempt gapless switch!
                    if let Some(next_track) = c.next_preloaded.take() {
                        c.current = Some(next_track);
                        c.frame_cursor = 0.0;
                        c.ab_start = None;
                        c.ab_end = None;
                        c.gapless_switched = true;
                        let new_cur = c.current.as_ref().unwrap();
                        if new_cur.samples.len() >= 2 {
                            (new_cur.samples[0], new_cur.samples[1])
                        } else {
                            (0.0, 0.0)
                        }
                    } else {
                        c.playing = false;
                        c.paused = false;
                        c.track_ended = true;
                        (0.0, 0.0)
                    }
                } else {
                    let frac = (c.frame_cursor - idx as f64) as f32;
                    let i0 = idx * 2;
                    let i1 = ((idx + 1).min(total_frames - 1)) * 2;
                    let sl = cur.samples[i0] + (cur.samples[i1] - cur.samples[i0]) * frac;
                    let sr_s = cur.samples[i0 + 1] + (cur.samples[i1 + 1] - cur.samples[i0 + 1]) * frac;
                    let step = (cur.sample_rate as f64 / out_sr.max(1) as f64) * speed;
                    c.frame_cursor += step;

                    let norm_g = if norm_on { cur.rms_gain } else { 1.0 };
                    (sl * norm_g, sr_s * norm_g)
                }
            }
        } else {
            (0.0, 0.0)
        };

        if eq_on {
            for filt in c.eq_filters.iter_mut() {
                let (fl, fr) = filt.process_stereo(l, r);
                l = fl;
                r = fr;
            }
        }

        if vinyl_on && c.playing {
            let n1 = c.next_rand() * 0.0045;
            let n2 = c.next_rand() * 0.0045;
            let crackle = if c.next_rand() > 0.9992 {
                c.next_rand() * 0.05
            } else {
                0.0
            };
            l += n1 + crackle;
            r += n2 + crackle * 0.7;
        }

        l = (l * gain).clamp(-1.0, 1.0);
        r = (r * gain).clamp(-1.0, 1.0);

        peak_l = peak_l.max(l.abs());
        peak_r = peak_r.max(r.abs());

        let base = f * out_ch;
        if out_ch == 1 {
            data[base] = (l + r) * 0.5;
        } else {
            data[base] = l;
            data[base + 1] = r;
            for ch in 2..out_ch {
                data[base + ch] = 0.0;
            }
        }
    }

    c.vu_left = c.vu_left * 0.6 + peak_l * 0.4;
    c.vu_right = c.vu_right * 0.6 + peak_r * 0.4;
}

pub fn decode_audio_file(path: &str) -> Result<DecodedAudio, String> {
    match decode_audio_file_symphonia(path) {
        Ok(decoded) => Ok(decoded),
        Err(sym_err) => {
            // 2차 폴백: Windows 내장 Media Foundation (.wma, .asf, .opus, .m4a, .aac, .mp4 등)
            if let Ok((interleaved_stereo, sample_rate, orig_channels, codec_name)) =
                crate::mf_decoder::decode_with_media_foundation(path)
            {
                let total_frames = interleaved_stereo.len() / 2;
                let duration_sec = total_frames as f64 / sample_rate.max(1) as f64;
                let sum_sq: f64 = interleaved_stereo
                    .iter()
                    .map(|&s| (s as f64) * (s as f64))
                    .sum();
                let rms = (sum_sq / (interleaved_stereo.len().max(1) as f64)).sqrt() as f32;
                let rms_gain = if rms > 0.0001 {
                    (0.2_f32 / rms).clamp(0.25, 4.0)
                } else {
                    1.0
                };
                return Ok(DecodedAudio {
                    path: path.to_string(),
                    samples: interleaved_stereo,
                    sample_rate,
                    channels: orig_channels,
                    duration_sec,
                    seekable: duration_sec > 0.0,
                    codec_name,
                    rms_gain,
                });
            }
            Err(sym_err)
        }
    }
}

fn decode_audio_file_symphonia(path: &str) -> Result<DecodedAudio, String> {
    let file = File::open(path).map_err(|e| format!("파일 열기 실패 ({}): {}", path, e))?;
    let mss = MediaSourceStream::new(Box::new(file), Default::default());

    let mut hint = Hint::new();
    if let Some(ext) = Path::new(path).extension().and_then(|s| s.to_str()) {
        hint.with_extension(ext);
    }

    let probed = symphonia::default::get_probe()
        .format(
            &hint,
            mss,
            &FormatOptions::default(),
            &MetadataOptions::default(),
        )
        .map_err(|e| format!("지원하지 않거나 손상된 오디오 형식: {}", e))?;

    let mut format = probed.format;
    let track = format
        .tracks()
        .iter()
        .find(|t| t.codec_params.codec != CODEC_TYPE_NULL)
        .ok_or_else(|| "오디오 트랙을 찾을 수 없습니다.".to_string())?;

    let track_id = track.id;
    let sample_rate = track.codec_params.sample_rate.unwrap_or(44100);
    let orig_channels = track
        .codec_params
        .channels
        .map(|ch| ch.count() as u16)
        .unwrap_or(2);
    let codec_name = friendly_codec_name(track.codec_params.codec);

    let mut decoder = symphonia::default::get_codecs()
        .make(&track.codec_params, &DecoderOptions::default())
        .map_err(|e| format!("코덱 디코더 초기화 실패 ({}): {}", codec_name, e))?;

    let mut interleaved_stereo: Vec<f32> = Vec::new();
    let mut sum_sq: f64 = 0.0;

    loop {
        let packet = match format.next_packet() {
            Ok(p) => p,
            Err(SymphoniaError::IoError(ref e))
                if e.kind() == std::io::ErrorKind::UnexpectedEof =>
            {
                break;
            }
            Err(SymphoniaError::ResetRequired) => {
                break;
            }
            Err(_) => break,
        };

        if packet.track_id() != track_id {
            continue;
        }

        match decoder.decode(&packet) {
            Ok(audio_buf) => {
                let spec = *audio_buf.spec();
                let ch_count = spec.channels.count().max(1);
                let mut sbuf = SampleBuffer::<f32>::new(audio_buf.capacity() as u64, spec);
                sbuf.copy_interleaved_ref(audio_buf);
                let samples = sbuf.samples();
                let frame_cnt = samples.len() / ch_count;
                interleaved_stereo.reserve(frame_cnt * 2);
                for f in 0..frame_cnt {
                    let l = samples[f * ch_count];
                    let r = if ch_count > 1 {
                        samples[f * ch_count + 1]
                    } else {
                        l
                    };
                    interleaved_stereo.push(l);
                    interleaved_stereo.push(r);
                    sum_sq += (l as f64) * (l as f64) + (r as f64) * (r as f64);
                }
            }
            Err(SymphoniaError::DecodeError(_)) => continue,
            Err(_) => break,
        }
    }

    let total_frames = interleaved_stereo.len() / 2;
    if total_frames == 0 {
        return Err("디코딩된 오디오 샘플이 없습니다(손상된 파일일 수 있음).".to_string());
    }

    let duration_sec = total_frames as f64 / sample_rate.max(1) as f64;
    let rms = (sum_sq / (interleaved_stereo.len().max(1) as f64)).sqrt() as f32;
    let target_rms = 0.2_f32; // ~ -14 dBFS
    let rms_gain = if rms > 0.0001 {
        (target_rms / rms).clamp(0.25, 4.0)
    } else {
        1.0
    };

    Ok(DecodedAudio {
        path: path.to_string(),
        samples: interleaved_stereo,
        sample_rate,
        channels: orig_channels,
        duration_sec,
        seekable: duration_sec > 0.0,
        codec_name,
        rms_gain,
    })
}

pub fn verify_audio_decode(path: &str) -> Result<AudioVerifyReport, String> {
    let t0 = Instant::now();
    let dec = decode_audio_file(path)?;
    let decode_ms = t0.elapsed().as_secs_f64() * 1000.0;
    let total_frames = dec.samples.len() / 2;

    let mut sum_l: f64 = 0.0;
    let mut sum_r: f64 = 0.0;
    let mut peak: f32 = 0.0;
    let mut hasher = Sha256::new();

    for f in 0..total_frames {
        let l = dec.samples[f * 2];
        let r = dec.samples[f * 2 + 1];
        sum_l += (l as f64) * (l as f64);
        sum_r += (r as f64) * (r as f64);
        peak = peak.max(l.abs()).max(r.abs());
        let li = (l.clamp(-1.0, 1.0) * 32767.0).round() as i16;
        let ri = (r.clamp(-1.0, 1.0) * 32767.0).round() as i16;
        hasher.update(li.to_le_bytes());
        hasher.update(ri.to_le_bytes());
    }

    let rms_l = (sum_l / total_frames.max(1) as f64).sqrt();
    let rms_r = (sum_r / total_frames.max(1) as f64).sqrt();
    let to_db = |v: f64| if v > 1e-9 { 20.0 * v.log10() } else { -120.0 };

    Ok(AudioVerifyReport {
        path: dec.path,
        codec_name: dec.codec_name,
        sample_rate: dec.sample_rate,
        channels: dec.channels,
        total_frames,
        duration_sec: dec.duration_sec,
        left_rms_db: to_db(rms_l),
        right_rms_db: to_db(rms_r),
        peak_linear: peak,
        pcm_i16_sha256: hex::encode(hasher.finalize()),
        decode_ms,
    })
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FormatSupportRow {
    pub extension: String,
    pub container: String,
    pub codec: String,
    pub module: String,
    pub playback: String,
    pub seek: String,
    pub tags_cover: String,
    pub notes: String,
}

pub fn get_format_support_table() -> Vec<FormatSupportRow> {
    vec![
        FormatSupportRow { extension: ".mp3".into(), container: "MPEG-1/2 Layer III".into(), codec: "MP3".into(), module: "symphonia-bundle-mp3 0.5".into(), playback: "지원(직접 검증)".into(), seek: "지원".into(), tags_cover: "ID3v2 / 표지 지원".into(), notes: "기본 검증 표본 통과".into() },
        FormatSupportRow { extension: ".wav".into(), container: "RIFF WAVE".into(), codec: "PCM".into(), module: "symphonia-format-riff 0.5".into(), playback: "지원(직접 검증)".into(), seek: "지원".into(), tags_cover: "RIFF INFO / ID3".into(), notes: "무손실 기준 음원 통과".into() },
        FormatSupportRow { extension: ".flac".into(), container: "FLAC".into(), codec: "FLAC (무손실)".into(), module: "symphonia-bundle-flac 0.5".into(), playback: "지원(직접 검증)".into(), seek: "지원".into(), tags_cover: "Vorbis Comment / 표지".into(), notes: "WAV 대비 비트-일치 검증".into() },
        FormatSupportRow { extension: ".m4a / .aac".into(), container: "MP4 / ADTS".into(), codec: "AAC-LC".into(), module: "symphonia-codec-aac 0.5".into(), playback: "모듈 내장(표본 검증 대상)".into(), seek: "지원".into(), tags_cover: "MP4 ilst / 표지".into(), notes: "DRM 없는 일반 AAC".into() },
        FormatSupportRow { extension: ".m4a (ALAC)".into(), container: "MP4".into(), codec: "ALAC (무손실)".into(), module: "symphonia-codec-alac 0.5".into(), playback: "모듈 내장(표본 검증 대상)".into(), seek: "지원".into(), tags_cover: "MP4 ilst / 표지".into(), notes: "Apple 무손실".into() },
        FormatSupportRow { extension: ".aiff / .aif".into(), container: "AIFF".into(), codec: "PCM".into(), module: "symphonia-format-isomp4/aiff".into(), playback: "모듈 내장".into(), seek: "지원".into(), tags_cover: "ID3".into(), notes: "비압축 PCM".into() },
        FormatSupportRow { extension: ".ogg".into(), container: "Ogg".into(), codec: "Vorbis".into(), module: "symphonia-codec-vorbis 0.5".into(), playback: "모듈 내장(표본 검증 대상)".into(), seek: "지원".into(), tags_cover: "Vorbis Comment".into(), notes: "오픈소스 손실 압축".into() },
        FormatSupportRow { extension: ".opus".into(), container: "Ogg / WebM".into(), codec: "Opus".into(), module: "Windows Media Foundation".into(), playback: "지원 (Windows 내장)".into(), seek: "지원".into(), tags_cover: "Vorbis Comment".into(), notes: "Windows 11/코덱 내장 자동 디코딩".into() },
        FormatSupportRow { extension: ".wma".into(), container: "ASF".into(), codec: "WMA".into(), module: "Windows Media Foundation".into(), playback: "지원 (Windows 내장)".into(), seek: "지원".into(), tags_cover: "ASF 태그 읽기 가능".into(), notes: "Windows 기본 내장 코덱 직결 지원".into() },
        FormatSupportRow { extension: ".ape".into(), container: "Monkey's Audio".into(), codec: "APE".into(), module: "외부 교체 모듈 후보".into(), playback: "미지원(안내 후 다음 곡)".into(), seek: "미지원".into(), tags_cover: "APEv2 읽기 가능".into(), notes: "추후 디코더 플러그인 추가".into() },
        FormatSupportRow { extension: ".wv".into(), container: "WavPack".into(), codec: "WavPack".into(), module: "외부 교체 모듈 후보".into(), playback: "미지원(안내 후 다음 곡)".into(), seek: "미지원".into(), tags_cover: "APEv2 읽기 가능".into(), notes: "추후 디코더 플러그인 추가".into() },
        FormatSupportRow { extension: ".dsf / .dff".into(), container: "DSD".into(), codec: "DSD64/128".into(), module: "별도 DSD 모듈 후보".into(), playback: "미지원(안내 후 다음 곡)".into(), seek: "미지원".into(), tags_cover: "ID3(DSF)".into(), notes: "PCM 변환 또는 DoP 모듈로 확장 예정".into() },
    ]
}

fn friendly_codec_name(codec: symphonia::core::codecs::CodecType) -> String {
    use symphonia::core::codecs::*;
    match codec {
        CODEC_TYPE_FLAC => "FLAC".to_string(),
        CODEC_TYPE_MP3 => "MP3".to_string(),
        CODEC_TYPE_AAC => "AAC".to_string(),
        CODEC_TYPE_ALAC => "ALAC".to_string(),
        CODEC_TYPE_VORBIS => "OGG Vorbis".to_string(),
        CODEC_TYPE_PCM_S16LE
        | CODEC_TYPE_PCM_S24LE
        | CODEC_TYPE_PCM_S32LE
        | CODEC_TYPE_PCM_F32LE
        | CODEC_TYPE_PCM_U8
        | CODEC_TYPE_PCM_S16BE
        | CODEC_TYPE_PCM_S24BE => "WAV PCM".to_string(),
        _ => format!("{:?}", codec),
    }
}

// Keep VecDeque imported without warning if needed later
#[allow(dead_code)]
fn _unused_marker(_: VecDeque<f32>) {}
