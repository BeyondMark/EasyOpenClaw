export function useIpc() {
  return {
    gateway: window.easyclaw?.gateway,
    config: window.easyclaw?.config,
    lifecycle: window.easyclaw?.lifecycle,
    channels: window.easyclaw?.channels,
    doctor: window.easyclaw?.doctor,
    logs: window.easyclaw?.logs,
  }
}
