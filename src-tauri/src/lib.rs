use std::sync::atomic::{AtomicBool, Ordering};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Manager, WindowEvent};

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

pub struct CloseToTray(pub AtomicBool);

#[tauri::command]
fn set_close_to_tray(state: tauri::State<'_, CloseToTray>, enabled: bool) {
    state.0.store(enabled, Ordering::Relaxed);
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
        .manage(CloseToTray(AtomicBool::new(true)))
        .invoke_handler(tauri::generate_handler![set_close_to_tray])
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .setup(|app| {
            /* Icone na bandeja (perto do relogio): fechar a janela so
               esconde o app, para a sala nao cair num clique errado.
               Sair de verdade e pelo menu do icone. */
            let open = MenuItem::with_id(app, "open", "Abrir o Screen", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Sair", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &quit])?;
            let mut tray = TrayIconBuilder::with_id("main")
                .tooltip("Screen")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.unminimize();
                            let _ = window.set_focus();
                        }
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.unminimize();
                            let _ = window.set_focus();
                        }
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let app = window.app_handle();
                let to_tray = app
                    .try_state::<CloseToTray>()
                    .map(|state| state.0.load(Ordering::Relaxed))
                    .unwrap_or(true);
                if to_tray {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o Screen");
}
