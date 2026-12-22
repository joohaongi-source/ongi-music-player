#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // WebView2 불필요 백그라운드 기능 비활성화로 메모리 점유 최소화
    if std::env::var_os("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS").is_none() {
        std::env::set_var(
            "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",
            "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,Translate,OptimizationHints --disable-background-networking --disable-component-update --js-flags=--max-old-space-size=128",
        );
    }
    ongi_music_player_lib::run()
}
