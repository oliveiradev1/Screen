use tauri::Manager;

/* A barra flutuante "esta compartilhando sua tela" e do Chromium do
   WebView2, nao do Screen. Num app de verdade ela nao faz sentido: o
   proprio app ja mostra que esta ao vivo e tem o botao de parar.
   Este vigia esconde essa janela quando ela aparece. So esconde a
   janela da barra, pelo titulo; nao mexe em mais nada do processo. */
#[cfg(windows)]
mod share_bar {
    use windows::core::BOOL;
    use windows::Win32::Foundation::{HWND, LPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowTextLengthW, GetWindowTextW, IsWindowVisible, ShowWindow,
        SW_HIDE,
    };

    unsafe extern "system" fn visit(hwnd: HWND, _lparam: LPARAM) -> BOOL {
        unsafe {
            if IsWindowVisible(hwnd).as_bool() {
                let len = GetWindowTextLengthW(hwnd);
                if len > 0 && len < 512 {
                    let mut buf = vec![0u16; (len + 1) as usize];
                    let read = GetWindowTextW(hwnd, &mut buf);
                    if read > 0 {
                        let title = String::from_utf16_lossy(&buf[..read as usize]);
                        let lower = title.to_lowercase();
                        if lower.contains("compartilhando sua tela")
                            || lower.contains("sharing your screen")
                            || lower.contains("sharing a window")
                            || lower.contains("compartilhando uma janela")
                        {
                            let _ = ShowWindow(hwnd, SW_HIDE);
                        }
                    }
                }
            }
        }
        BOOL(1)
    }

    pub fn watch() {
        std::thread::spawn(|| loop {
            unsafe {
                let _ = EnumWindows(Some(visit), LPARAM(0));
            }
            std::thread::sleep(std::time::Duration::from_millis(400));
        });
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(windows)]
    share_bar::watch();
    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }));
    }

    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o Screen");
}
