// Advertise a pointer on the isolated headless Sway seat so Chromium receives
// the mouse events sent by swaymsg. Never run against a desktop session.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <wayland-client.h>
static const struct wl_interface pointer = {"zwlr_virtual_pointer_v1", 1, 0, NULL, 0, NULL};
static const struct wl_interface *args[] = {&wl_seat_interface, &pointer};
static const struct wl_message methods[] = {{"create_virtual_pointer", "?on", args}};
static const struct wl_interface manager = {"zwlr_virtual_pointer_manager_v1", 1, 1, methods, 0, NULL};
static void reg(void *data, struct wl_registry *r, uint32_t id, const char *iface, uint32_t v) {
  if (strcmp(iface, manager.name))
    return;
  struct wl_proxy *m = wl_registry_bind(r, id, &manager, 1);
  wl_proxy_marshal_constructor(m, 0, &pointer, NULL, NULL);
}
static void gone(void *d, struct wl_registry *r, uint32_t id) {}
int main() {
  struct wl_display *d = wl_display_connect(NULL);
  if (!d)
    return 1;
  struct wl_registry_listener l = {reg, gone};
  wl_registry_add_listener(wl_display_get_registry(d), &l, NULL);
  while (wl_display_dispatch(d) >= 0) {
  }
}
