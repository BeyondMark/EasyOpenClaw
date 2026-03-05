export function useIpc() {
  return {
    gateway: window.easyclaw?.gateway,
    config: window.easyclaw?.config,
    install: window.easyclaw?.install,
    channels: window.easyclaw?.channels,
    doctor: window.easyclaw?.doctor,
    logs: window.easyclaw?.logs,
  }
}
