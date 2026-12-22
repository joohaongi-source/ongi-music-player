#[cfg(target_os = "windows")]
use std::collections::HashSet;

/// 현재 앱 프로세스 및 모든 자식 프로세스(WebView2 등)의 미사용 Working Set 메모리를 OS에 반환
#[cfg(target_os = "windows")]
pub fn trim_process_tree_memory() {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
    };
    use windows::Win32::System::ProcessStatus::EmptyWorkingSet;
    use windows::Win32::System::Threading::{
        GetCurrentProcess, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SET_QUOTA,
    };

    unsafe {
        // 1. 부모(Rust) 프로세스 정리
        let _ = EmptyWorkingSet(GetCurrentProcess());

        // 2. 자식(WebView2 포함) 프로세스 트리 탐색 후 정리
        let my_pid = std::process::id();
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return;
        };
        let mut pairs: Vec<(u32, u32)> = Vec::new();
        let mut entry = PROCESSENTRY32W {
            dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        if Process32FirstW(snap, &mut entry).is_ok() {
            loop {
                pairs.push((entry.th32ProcessID, entry.th32ParentProcessID));
                if Process32NextW(snap, &mut entry).is_err() {
                    break;
                }
            }
        }
        let _ = CloseHandle(snap);

        let mut target_pids: HashSet<u32> = HashSet::new();
        target_pids.insert(my_pid);
        let mut changed = true;
        while changed {
            changed = false;
            for &(pid, ppid) in &pairs {
                if target_pids.contains(&ppid) && !target_pids.contains(&pid) {
                    target_pids.insert(pid);
                    changed = true;
                }
            }
        }
        target_pids.remove(&my_pid);

        for pid in target_pids {
            if let Ok(h) = OpenProcess(
                PROCESS_SET_QUOTA | PROCESS_QUERY_LIMITED_INFORMATION,
                false,
                pid,
            ) {
                let _ = EmptyWorkingSet(h);
                let _ = CloseHandle(h);
            }
        }
    }
}

#[cfg(not(target_os = "windows"))]
pub fn trim_process_tree_memory() {}

/// Windows 내장 Media Foundation으로 WMA / OPUS / M4A / AAC / ASF 등 오디오 파일을
/// 32-bit float 스테레오 PCM으로 디코딩 (추가 설치/용량 증가 0MB)
#[cfg(target_os = "windows")]
pub fn decode_with_media_foundation(path: &str) -> Result<(Vec<f32>, u32, u16, String), String> {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows::core::PCWSTR;
    use windows::Win32::Media::MediaFoundation::{
        IMFMediaType, IMFSourceReader, MFAudioFormat_Float, MFCreateMediaType,
        MFCreateSourceReaderFromURL, MFMediaType_Audio, MFShutdown, MFStartup,
        MF_MT_AUDIO_BITS_PER_SAMPLE, MF_MT_AUDIO_NUM_CHANNELS, MF_MT_AUDIO_SAMPLES_PER_SECOND,
        MF_MT_MAJOR_TYPE, MF_MT_SUBTYPE, MF_SOURCE_READERF_ENDOFSTREAM,
        MF_SOURCE_READER_FIRST_AUDIO_STREAM, MF_VERSION, MFSTARTUP_LITE,
    };
    use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_MULTITHREADED};

    let ext = std::path::Path::new(path)
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_uppercase();

    unsafe {
        let com_hr = CoInitializeEx(None, COINIT_MULTITHREADED);
        let com_init = com_hr.is_ok();

        if let Err(e) = MFStartup(MF_VERSION, MFSTARTUP_LITE) {
            if com_init {
                CoUninitialize();
            }
            return Err(format!("Media Foundation 초기화 실패: {}", e));
        }

        let result = (|| -> Result<(Vec<f32>, u32, u16, String), String> {
            let wide: Vec<u16> = OsStr::new(path)
                .encode_wide()
                .chain(std::iter::once(0))
                .collect();

            let reader: IMFSourceReader = MFCreateSourceReaderFromURL(PCWSTR(wide.as_ptr()), None)
                .map_err(|e| format!("Windows Media Foundation 파일 열기 실패: {}", e))?;

            let stream_idx = MF_SOURCE_READER_FIRST_AUDIO_STREAM.0 as u32;

            // 출력 형식을 32-bit IEEE Float PCM으로 요청
            let out_type: IMFMediaType =
                MFCreateMediaType().map_err(|e| format!("미디어 타입 생성 실패: {}", e))?;
            out_type
                .SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Audio)
                .map_err(|e| e.to_string())?;
            out_type
                .SetGUID(&MF_MT_SUBTYPE, &MFAudioFormat_Float)
                .map_err(|e| e.to_string())?;
            out_type
                .SetUINT32(&MF_MT_AUDIO_BITS_PER_SAMPLE, 32)
                .map_err(|e| e.to_string())?;

            reader
                .SetCurrentMediaType(stream_idx, None, &out_type)
                .map_err(|e| format!("Windows 내장 코덱에서 지원하지 않는 형식입니다 ({}): {}", ext, e))?;

            let actual_type = reader
                .GetCurrentMediaType(stream_idx)
                .map_err(|e| e.to_string())?;
            let sample_rate = actual_type
                .GetUINT32(&MF_MT_AUDIO_SAMPLES_PER_SECOND)
                .unwrap_or(44100);
            let channels = actual_type
                .GetUINT32(&MF_MT_AUDIO_NUM_CHANNELS)
                .unwrap_or(2) as u16;
            let ch_usize = (channels as usize).max(1);

            let mut interleaved_stereo: Vec<f32> = Vec::new();
            loop {
                let mut flags: u32 = 0;
                let mut sample_opt = None;
                reader
                    .ReadSample(stream_idx, 0, None, Some(&mut flags), None, Some(&mut sample_opt))
                    .map_err(|e| format!("오디오 샘플 읽기 오류: {}", e))?;

                if (flags & (MF_SOURCE_READERF_ENDOFSTREAM.0 as u32)) != 0 {
                    break;
                }

                if let Some(sample) = sample_opt {
                    if let Ok(buf) = sample.ConvertToContiguousBuffer() {
                        let mut ptr: *mut u8 = std::ptr::null_mut();
                        let mut cur_len: u32 = 0;
                        if buf.Lock(&mut ptr, None, Some(&mut cur_len)).is_ok() {
                            let float_cnt = (cur_len as usize) / 4;
                            let floats = std::slice::from_raw_parts(ptr as *const f32, float_cnt);
                            let frames = float_cnt / ch_usize;
                            interleaved_stereo.reserve(frames * 2);
                            for f in 0..frames {
                                let l = floats[f * ch_usize];
                                let r = if ch_usize > 1 {
                                    floats[f * ch_usize + 1]
                                } else {
                                    l
                                };
                                interleaved_stereo.push(l);
                                interleaved_stereo.push(r);
                            }
                            let _ = buf.Unlock();
                        }
                    }
                }
            }

            if interleaved_stereo.is_empty() {
                return Err("디코딩된 오디오 샘플이 없습니다.".to_string());
            }

            let codec_label = match ext.as_str() {
                "WMA" | "ASF" => "WMA (WinMF)".to_string(),
                "OPUS" => "OPUS (WinMF)".to_string(),
                "M4A" | "MP4" | "AAC" => "AAC/M4A (WinMF)".to_string(),
                _ => format!("{} (WinMF)", ext),
            };
            Ok((interleaved_stereo, sample_rate, channels, codec_label))
        })();

        let _ = MFShutdown();
        if com_init {
            CoUninitialize();
        }
        result
    }
}

#[cfg(not(target_os = "windows"))]
pub fn decode_with_media_foundation(_path: &str) -> Result<(Vec<f32>, u32, u16, String), String> {
    Err("Media Foundation은 Windows에서만 지원됩니다.".to_string())
}
