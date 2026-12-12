#include <algorithm>
#include <cairo-ft.h>
#include <cmath>
#include <cstdio>
#include <map>
#include <mutex>
#include <string>
#include <vector>
using namespace std;
using S = cairo_surface_t;
thread_local cairo_t *c;
thread_local double timecode;
const int ink = 0x1f0f4d, iris = 0x6c4df6, gold = 0xffc845, paper = 0xfafaff, lilac = 0xe9e4ff,
          white = 0xffffff;
double clamp1(double t) { return clamp(t, 0., 1.); }
double smooth(double t) {
  t = clamp1(t);
  return t * t * t * (10 + t * (-15 + 6 * t));
}
double ease(double t) { return 1 - pow(1 - clamp1(t), 4); }
double mix(double a, double b, double u) { return a + (b - a) * u; }
void color(int k, double a = 1) {
  cairo_set_source_rgba(c, (k >> 16) / 255., (k >> 8 & 255) / 255., (k & 255) / 255., a);
}
void save() { cairo_save(c); }
void restore() { cairo_restore(c); }
void at(double x, double y, double scale = 1, double angle = 0) {
  cairo_translate(c, x, y);
  cairo_scale(c, scale, scale);
  cairo_rotate(c, angle);
}
void box(double x, double y, double w, double h, double r) {
  cairo_new_sub_path(c);
  for (int i = 0; i < 4; i++)
    cairo_arc(c, x + (i == 1 || i == 2 ? r : w - r), y + (i < 2 ? h - r : r), r, i * M_PI_2,
              (i + 1) * M_PI_2);
  cairo_close_path(c);
}
void rect(double x, double y, double w, double h, double r, int k, int stroke = -1, double sw = 4,
          double alpha = 1) {
  box(x, y, w, h, r);
  if (k != -1) {
    color(k, alpha);
    cairo_fill_preserve(c);
  }
  if (stroke != -1) {
    cairo_set_line_width(c, sw);
    color(stroke, alpha);
    cairo_stroke(c);
  }
  cairo_new_path(c);
}
void dot(double x, double y, double r, int k, double a = 1) {
  color(k, a);
  cairo_arc(c, x, y, r, 0, 2 * M_PI);
  cairo_fill(c);
}
void bg(int k, bool grid = true) {
  color(k);
  cairo_paint(c);
  if (grid)
    for (int x = 0; x < 1970; x += 48)
      for (int y = 0; y < 1130; y += 48)
        dot(x + fmod(timecode * 6, 48), y, 2, k == iris || k == ink ? white : iris, .19);
}
void card(double x, double y, double w, double h, double r = 30, int k = white, double offset = 11) {
  rect(x + offset, y + offset, w, h, r, ink);
  rect(x, y, w, h, r, k, ink, 5);
}
cairo_font_face_t *font() {
  thread_local auto face = []() {
    FT_Library lib;
    FT_Init_FreeType(&lib);
    FT_Face f;
    if (FT_New_Face(lib, "takes/font.ttf", 0, &f))
      abort();
    return cairo_ft_font_face_create_for_ft_face(f, 0);
  }();
  return face;
}
void text(string s, double x, double y, double size, int k = ink, double align = .5, double maxw = 1820,
          double weight = 800) {
  save();
  auto o = cairo_font_options_create();
  cairo_font_options_set_hint_metrics(o, CAIRO_HINT_METRICS_OFF);
  cairo_font_options_set_hint_style(o, CAIRO_HINT_STYLE_NONE);
  cairo_font_options_set_variations(o, ("wght=" + to_string((int)weight)).c_str());
  cairo_set_font_options(c, o);
  cairo_font_options_destroy(o);
  cairo_set_font_face(c, font());
  cairo_set_font_size(c, size);
  cairo_text_extents_t e;
  cairo_text_extents(c, s.c_str(), &e);
  at(x, y, min(1., maxw / e.width));
  color(k);
  cairo_move_to(c, -e.x_bearing - e.width * align, .36 * size);
  cairo_show_text(c, s.c_str());
  restore();
}
S *asset(string id) {
  static map<string, pair<S *, int>> cache;
  static mutex m;
  lock_guard lock(m);
  static int tick = 0;
  auto &p = cache[id];
  p.second = ++tick;
  if (!p.first) {
    p.first = cairo_image_surface_create_from_png(("takes/" + id + ".png").c_str());
    if (cairo_surface_status(p.first)) {
      fprintf(stderr, "missing %s\n", id.c_str());
      abort();
    }
    if (cache.size() > 19) {
      auto old = min_element(cache.begin(), cache.end(),
                             [](auto &a, auto &b) { return a.second.second < b.second.second; });
      cairo_surface_destroy(old->second.first);
      cache.erase(old);
    }
  }
  return cairo_surface_reference(p.first);
}
void img(string id, double x, double y, double w, double a = 1) {
  S *s = asset(id);
  save();
  at(x, y, w / cairo_image_surface_get_width(s));
  cairo_set_source_surface(c, s, 0, 0);
  cairo_pattern_set_filter(cairo_get_source(c), CAIRO_FILTER_BILINEAR);
  cairo_paint_with_alpha(c, a);
  restore();
  cairo_surface_destroy(s);
}
void pointer(double x, double y, double dt, double scale = 1, int k = ink) {
  save();
  at(x, y, scale * (1 - .16 * exp(-pow(dt / .085, 2))));
  if (dt > -.35 && dt < .55) {
    double u = clamp1(dt / .55);
    dot(0, 0, 38 + 27 * u, gold, .35 * smooth((dt + .35) / .25) * (1 - u));
    if (dt >= 0) {
      color(gold, 1 - u);
      cairo_arc(c, 0, 0, 18 + 60 * ease(u), 0, 2 * M_PI);
      cairo_set_line_width(c, 8 * (1 - u));
      cairo_stroke(c);
    }
  }
  cairo_set_line_join(c, CAIRO_LINE_JOIN_ROUND);
  for (int i : {1, 0}) {
    save();
    at(i * 3, i * 5);
    cairo_move_to(c, 0, 0);
    for (auto [a, b] : vector<pair<int, int>>{{14, 59}, {25, 43}, {42, 68}, {53, 60}, {36, 36}, {57, 32}})
      cairo_line_to(c, a, b);
    cairo_close_path(c);
    color(i ? ink : k);
    cairo_fill_preserve(c);
    color(i ? ink : white, i ? .38 : 1);
    cairo_set_line_width(c, 5);
    cairo_stroke(c);
    restore();
  }
  restore();
}
struct Crop {
  double x, y, w, h;
};
Crop tween(Crop a, Crop b, double u) {
  return {mix(a.x, b.x, u), mix(a.y, b.y, u), mix(a.w, b.w, u), mix(a.h, b.h, u)};
}
struct Hit {
  double t, x, y;
};
void cursor(double t, vector<Hit> path, double scale = 1) {
  if (path.empty())
    return;
  Hit a = path[0], b = a;
  for (auto h : path) {
    b = h;
    if (t < h.t)
      break;
    a = h;
  }
  double u = smooth((t - b.t + 1.12) / .74);
  double d = t - (abs(t - a.t) < abs(t - b.t) ? a.t : b.t);
  if (t < path[0].t + .6)
    d = 3;
  pointer(mix(a.x, b.x, u), mix(a.y, b.y, u) - sin(M_PI * u) * 36, d, scale);
}
void panel(string name, Crop crop, double x, double y, double width, double r = 24, bool frame = true) {
  double z = width / crop.w, h = crop.h * z;
  if (frame)
    card(x - width / 2, y - h / 2, width, h, r);
  save();
  box(x - width / 2, y - h / 2, width, h, r);
  cairo_clip(c);
  at(x - width / 2, y - h / 2, z);
  img(name, -crop.x, -crop.y, 1360);
  restore();
  if (frame)
    rect(x - width / 2, y - h / 2, width, h, r, -1, ink, 5);
}
string typed(string key, double t, double duration, int count) {
  return key + to_string(2 * min(count - 1, int(clamp1(t / duration) * count)));
}
