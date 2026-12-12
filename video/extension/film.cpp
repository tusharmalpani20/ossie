#include "draw.hpp"
#include <fstream>
#include <omp.h>
// Coordinates in logical pixels, recorded at 2x on the private Chromium display.
const Crop side{0, 87, 1360, 713}, options{991, 126, 360, 385}, confirmStart{991, 415, 360, 377},
    check{995, 242, 338, 390}, play{360, 180, 640, 466}, publishBox{354, 243, 638, 314},
    shareBox{354, 174, 638, 452}, confirm{334, 190, 678, 420};
int reels[3] = {8, 103, 212};
void spark(double x, double y, double r, int k) {
  save();
  at(x, y, 1, .1 + sin(timecode * 2) * .14);
  color(k);
  for (int i = 0; i < 4; i++) {
    cairo_move_to(c, 0, 0);
    cairo_line_to(c, r, 0);
    cairo_curve_to(c, .25 * r, .1 * r, .1 * r, .25 * r, 0, r);
    cairo_close_path(c);
    cairo_fill(c);
    cairo_rotate(c, M_PI_2);
  }
  restore();
}
void badge(string label, double x, double y, double w, int k = gold) {
  card(x - w / 2, y - 48, w, 96, 48, k, 7);
  text(label, x, y - 3, 43, ink, .5, w - 60);
}
void finalCard(double t, bool walk) {
  bg(paper);
  double u = ease(t / .65);
  save();
  at(960, 340 + 50 * (1 - u), .85 + .15 * u);
  img("logo", -460, -150, 920);
  restore();
  spark(348, 271, 58 * u, gold);
  spark(1570, 400, 70 * u, iris);
  spark(1460, 183, 30 * u, gold);
  double v = ease((t - .23) / .58);
  text(walk ? "Give your team a path to follow." : "Show it once. Let them try.", 960, 586 + 55 * (1 - v),
       92, ink, .5, 1640);
  if (t > .61) {
    save();
    at(960, 813, max(.01, ease((t - .61) / .47)));
    badge("Create your first Demo", 0, 0, 626);
    restore();
  }
  if (t > 1.03) {
    double a = smooth((t - 1.03) / .85);
    pointer(1670 - 441 * a, 1010 - 181 * a, 5, 1.26, iris);
  }
}
void wipe(double t, double atTime, int k = iris) {
  double u = (t - atTime + .36) / .72;
  if (u < 0 || u > 1)
    return;
  save();
  at(-1280 + 4480 * u, 540, 1, -.14);
  rect(-1120, -900, 2240, 1800, 0, k);
  rect(1050, -900, 70, 1800, 0, gold);
  restore();
}
void header(int n, string label, double t) {
  rect(0, 0, 1920, 132, 0, white);
  rect(0, 130, 1920, 4, 0, ink);
  img("logo", 47, 24, 248);
  text(label, 960, 63, 49, ink, .5, 1190);
  for (int i = 1; i < 6; i++)
    rect(1610 + i * 40, 59, 30, 14, 7, i < n ? iris : i == n ? gold : lilac);
  rect(0, 1071, 1920 * clamp1((t - 3.5) / 47), 9, 0, iris);
}
void footage(int index, double t) {
  double x = index == 1 ? 817 : 487, y = 553;
  save();
  cairo_arc(c, x, y, 22, 0, 2 * M_PI);
  cairo_clip(c);
  img("reel" + to_string(reels[index] + int(fmod(t * 27, 40.))), 0, 0, 1360);
  restore();
}
void screen(string name, Crop crop, double w, double x, double y, double t, vector<Hit> moves = {},
            double intro = 2, int movie = -1) {
  double h = w * crop.h / crop.w;
  if (h > 870) {
    w *= 870 / h;
    h = 870;
  }
  double s = .96 + .04 * ease(intro / .42);
  save();
  at(x, y + 40 * (1 - ease(intro / .42)), s);
  panel(name, crop, 0, 0, w, 22);
  at(-w / 2, -h / 2, w / crop.w);
  at(-crop.x, -crop.y);
  if (movie >= 0)
    footage(movie, t);
  cursor(t, moves, 1.05 * crop.w / w);
  restore();
}

// Keep the same real tab and side panel together through all three clicks.
void recording(double t, bool tutorial) {
  double u = tutorial ? t - 10.45 : t - 13.95;
  double a = tutorial ? 2.05 : 1.14, b = tutorial ? 4.28 : 2.51, d = tutorial ? 6.65 : 3.87;
  double end = tutorial ? 10.68 : 5.47;
  string name = u < a - .28   ? "record"
                : u < a + .13 ? "over0"
                : u < b - .28 ? "logged0"
                : u < b + .13 ? "over1"
                : u < d - .28 ? "logged1"
                : u < d + .13 ? "over2"
                              : "logged2";
  double z = smooth((u - d - .32) / (tutorial ? 1.47 : .82));
  Crop close = {991, 126, 360, 442};
  Crop camera = tutorial ? tween(side, close, z) : side;
  double w = tutorial ? 1650 - 790 * z : 1560 + 70 * ease(u / 4);
  vector<Hit> moves = {{0, 877, 478}, {a, 198, 654}, {b, 704, 654}, {d, 198, 654}, {end - .14, 1282, 392}};
  // Follow the cursor into the side panel before zooming in.
  if (tutorial) {

    if (u > 6.95) {
      double v = smooth((u - 6.95) / 1.13);
      screen(name, camera, w, 960, 594, u, {}, u);
      double scale = min(w / camera.w, 870 / camera.h) * (.96 + .04 * ease(u / .42));
      pointer(960 + (mix(198, 1282, v) - camera.x - camera.w / 2) * scale,
              594 + (mix(654, 392, v) - camera.y - camera.h / 2 - 55 * sin(v * M_PI)) * scale,
              u < 7.25 ? u - d : u - 10.54);
      return;
    }
  }
  screen(name, camera, w, 960, tutorial ? 594 : 618, u, moves, u);
}
void walk(double t) {
  bg(lilac);
  if (t < 3.5) {
    double u = ease(t / .88);
    img("logo", 107, 142, 402);
    text("Build a", 118, 408, 118, ink, 0);
    text("clickable", 118, 548, 118, iris, 0);
    text("Demo.", 118, 688, 118, ink, 0);
    save();
    at(1341 + 340 * (1 - u), 535, .93 + .07 * u, .025 * (1 - u));
    panel("view1", play, 0, 0, 952);
    restore();
    pointer(1450 - 396 * smooth((t - 1) / 1.4), 851 - 107 * smooth((t - 1) / 1.4), t - 2.65, 1.3);
    spark(833, 202, 52, gold);
    spark(1620, 933, 56, iris);

  } else if (t < 8.55) {
    header(1, t < 5.85 ? "Open Ossie Capture in the side panel" : "Choose Demo from the capture menu", t);
    double z = smooth((t - 4.38) / 1.15);
    auto crop = tween(side, options, z);
    screen(t < 5.97   ? "ready"
           : t < 7.35 ? "menu"
                      : "demo",
           crop, 1650 - 870 * z, 960, 594, t,
           {{3.5, 1105, 388}, {5.85, 1311, 349}, {7.23, 1218, 450}, {8.43, 1150, 349}}, t - 3.5);
  } else if (t < 10.45) {
    header(1, "Start recording this tab", t);
    screen("choose", confirmStart, 774, 960, 594, t, {{8.55, 1080, 600}, {10.28, 1310, 745}}, t - 8.55);
  } else if (t < 21.4) {
    header(2,
           t < 13.8    ? "Book a hike as you normally would"
           : t < 17.65 ? "Ossie captures each click and screenshot"
                       : "Finish to review the three actions",
           t);
    recording(t, true);
  } else if (t < 26.4) {
    header(3, t < 23.15 ? "Check where each click landed" : "Edit the instruction your guests will see", t);
    string name = t < 23.25 ? "review" : "word" + to_string(min(4, int((t - 23.25) * 3.1)));
    screen(name, check, 735, 960, 597, t, {{21.4, 1200, 460}, {23.12, 1127, 591}, {26.27, 1297, 275}},
           t - 21.4);
  } else if (t < 29.15) {
    header(3, "Review the remaining screens", t);
    string name = t < 26.9    ? "second"
                  : t < 27.65 ? "edit0"
                  : t < 28.02 ? "third"
                  : t < 28.47 ? "edit1"
                              : "finalReview";
    double z = smooth((t - 27.83) / .71);
    screen(name, tween(check, {995, 242, 338, 552}, z), 733 - 210 * z, 960, 595, t,
           {{26.4, 1220, 309}, {27.53, 1297, 275}, {29.03, 1195, 770}});
  } else if (t < 30.7) {
    header(3, "Save the recording as a private draft", t);
    screen("save", {991, 579, 360, 212}, 1020, 960, 592, t, {{29.15, 1082, 693}, {30.56, 1267, 744}},
           t - 29.15);
  } else if (t < 32.22) {
    header(3, "Open the captured Demo in Ossie", t);
    screen("saved", {991, 126, 360, 379}, 790, 960, 591, t, {{30.7, 1102, 315}, {32.1, 1170, 429}},
           t - 30.7);
  } else if (t < 33.9) {
    header(3, "Name your Demo", t);
    string name = t < 32.55 ? "details" : t < 32.77 ? "title0" : t < 33.02 ? "title1" : "title2";
    screen(name, {906, 0, 439, 188}, 1120, 960, 590, t, {}, t - 32.22);
  } else if (t < 35.65) {
    header(4, "Publish the three captured screens", t);
    screen(t < 35.11 ? "generated" : "publish", {0, 66, 1335, 728}, 1560, 960, 595, t,
           {{33.9, 715, 388}, {35.53, 1108, 131}}, t - 33.9);
  } else if (t < 38) {
    header(4, "The Demo stays private until you share it", t);
    screen("pub", publishBox, 1320, 960, 599, t, {{35.65, 786, 432}, {37.88, 944, 519}}, t - 35.65);
  } else if (t < 40.05) {
    header(4, "Choose Share published copy", t);
    screen("published", shareBox, 1130, 960, 595, t, {{38, 777, 444}, {39.94, 945, 584}}, t - 38);
  } else if (t < 42.95) {
    header(4, "Create a link for your guests", t);
    auto image = t < 40.3 ? "share" : t < 41.97 ? typed("link", t - 40.3, 1.22, 10) : "named";
    screen(image, {334, 340, 678, 167}, 1320, 960, 436, t, {}, t - 40.05);
    screen(image, {334, 706, 678, 78}, 1320, 960, 757, t, {}, t - 40.14);
    cursor(t, {{40.05, 1336, 473}, {42.83, 1520, 759}});
  } else if (t < 45) {
    header(4, "Open the link to see what guests see", t);
    screen(t < 44.22 ? "shared" : "open", confirm, 1340, 960, 592, t, {{42.95, 909, 548}, {44.60, 800, 459}},
           t - 42.95);
  } else if (t < 51) {
    header(5, "Try the booking one click at a time", t);
    int i = t < 47.25 ? 0 : t < 49.1 ? 1 : 2;
    screen("view" + to_string(i + 1), play, 1510, 960, 595, t,
           {{45, 702, 414}, {47.13, 487, 553}, {48.98, 817, 553}, {50.88, 487, 553}}, t - 45, i);
  } else if (t < 52.55) {
    header(5, "Your interactive Demo is complete", t);
    screen("view4", {440, 183, 480, 200}, 1000, 960, 593, t, {}, t - 51);
  } else
    finalCard(t - 52.55, true);
  for (double a : {3.5, 21.4, 33.9, 45., 52.55})
    wipe(t, a);
}
// The launch cut uses the guide dot as a recurring point of focus.
void bubble(double x, double y, double w, string line, int k, double u, double angle) {
  if (u <= 0)
    return;
  save();
  at(x, y + 92 * (1 - ease(u)), .8 + .2 * ease(u), angle * ease(u));
  card(-w / 2, -105, w, 210, 52, k, 15);
  text(line, 0, -7, 99, ink, .5, w - 92);
  restore();
}
void phrase(string line, double x, double y, int k, double size, double u, double align = .5,
            double maxw = 1700) {
  if (u <= 0)
    return;
  save();
  cairo_rectangle(c, 0, y - size * .74, 1920, size * 1.45);
  cairo_clip(c);
  text(line, x, y + size * 1.42 * (1 - ease(u)), size, k, align, maxw);
  restore();
}
void launch(double t) {
  if (t < 4.15) {
    bg(iris);
    double z = ease(t / .77);
    save();
    at(960, 540, 1.04 - .04 * z);
    dot(619, 63, 303, ink);
    dot(611, 54, 301, paper);
    img("curious", 376 - 14 * z, -245 + 24 * sin(t * 2), 530);
    bubble(-171, -236 + 16 * sin(t * 2), 1120, "Where do I click?", white, 1, -.046);
    bubble(-377, 46, 772, "Then what?", gold, (t - 1.02) / .42, .032);
    bubble(-146, 295, 1190, "Can you show me again?", lilac, (t - 2.04) / .48, -.029);
    restore();
    spark(156, 435, 48, gold);
    spark(1695, 208, 78, gold);
    spark(1513, 149, 30, white);
    double u = smooth((t - .35) / 1.13), v = smooth((t - 1.8) / .91);
    pointer(1200 - u * 456 + v * 410, 357 + u * 277 + v * 230, t - 3.52, 1.8);
    if (t > 3.53)
      dot(1154, 864, 1660 * smooth((t - 3.53) / .62), gold);
  } else if (t < 6.85) {
    bg(gold, false);
    double z = smooth((t - 4.9) / .52);
    text("Show it once.", 960, 516 - 124 * z, 184, ink, .5, 1630);
    phrase("Let them try.", 960, 640, iris, 180, (t - 5.04) / .58);
    if (t > 5.65) {
      save();
      at(961, 805);
      rect(-490, 0, 980 * ease((t - 5.65) / .56), 18, 9, ink);
      restore();
    }
  } else if (t < 10) {
    bg(paper);
    double a = ease((t - 6.85) / .8);
    save();
    at(960, 413 + 125 * (1 - a), .59 + .41 * a);
    img("logo", -592, -193, 1184);
    restore();
    phrase("Turn browser clicks into interactive demos.", 960, 762, ink, 70, (t - 7.42) / .64, .5, 1650);
    spark(238, 300, 58 * a, gold);
    spark(1667, 497, 92 * a, iris);
    spark(1597, 281, 35 * a, gold);

  } else if (t < 13.95) {
    bg(lilac);
    double d = t - 10;
    phrase("Document", 99, 315, ink, 118, (d + .13) / .52, 0, 786);
    phrase("or Demo?", 99, 462, iris, 118, d / .52, 0, 786);
    if (d > .48) {
      save();
      at(416, 705, ease((d - .48) / .45));
      badge("Ossie Capture", 0, 0, 553);
      restore();
    }
    screen(d < .96    ? "menu"
           : d < 2.33 ? "demo"
                      : "choose",
           d < 2.33 ? options : confirmStart, 743, 1392, 533, d,
           d < 2.33 ? vector<Hit>{{0, 1143, 389}, {.84, 1218, 450}, {2.21, 1150, 349}}
                    : vector<Hit>{{2.33, 1072, 594}, {3.66, 1310, 745}},
           d);
  } else if (t < 19.55) {
    bg(ink);
    text("Ossie records your clicks.", 960, 94, 78, white);
    recording(t, false);
  } else if (t < 21.96) {
    bg(lilac);
    double d = t - 19.55;
    phrase("Review", 106, 390, ink, 121, (d + .05) / .5, 0, 770);
    phrase("each step.", 106, 541, iris, 121, d / .5, 0, 770);
    spark(317, 812, 68, gold);
    string name = d < .42    ? "review"
                  : d < 1.47 ? "word" + to_string(min(4, int((d - .42) * 6)))
                  : d < 1.94 ? "edit0"
                             : "edit1";
    screen(name, check, 750, 1370, 537, d, {}, d);
  } else if (t < 25.65) {
    bg(iris);
    double a = smooth((t - 23.24) / .63);
    text(t < 23.55 ? "Publish a version." : "Share a link.", 960, 143, 88, white);
    if (a < 1)
      screen("pub", publishBox, 1300, 960 - 1750 * a, 627, t, {{21.96, 707, 438}, {23.13, 944, 519}},
             t - 21.96);
    if (a > 0)
      screen(t < 24.91 ? "shared" : "open", confirm, 1190, 2710 - 1750 * a, 622, t,
             {{23.55, 914, 514}, {25.23, 800, 460}});
  } else if (t < 32.35) {
    bg(paper);
    double d = t - 25.65;
    int i = d < 2.45 ? 0 : d < 4.55 ? 1 : 2;
    double a = smooth((d - .36) / 1.7);
    text("Now it’s their turn.", 960, 103, 83, ink);
    spark(336, 111, 43, iris);
    spark(1584, 102, 45, gold);
    screen("view" + to_string(i + 1), play, 1440 + 85 * a, 960, 620, t,
           {{25.65, 683, 437}, {27.98, 487, 553}, {30.08, 817, 553}, {32.11, 487, 553}}, d, i);
  } else
    finalCard(t - 32.35, false);
  for (double a : {6.85, 10., 13.95, 19.55, 25.65, 32.35})
    wipe(t, a, a == 21.96 || a == 25.65 ? ink : iris);
}
void cover(bool tutorial) {
  if (tutorial) {
    bg(lilac);
    img("logo", 88, 104, 495);
    text("Build a", 108, 408, 129, ink, 0);
    text("clickable", 108, 560, 129, iris, 0);
    text("Demo.", 108, 712, 129, ink, 0);
    badge("Ossie Capture", 356, 920, 496);
    save();
    at(1359, 546, 1, .055);
    card(-475, -310, 950, 650, 30, gold);
    restore();
    panel("logged0", side, 1345, 524, 1000);
    pointer(1363, 679, 0, 1.6);
    spark(959, 118, 63, iris);
    spark(1651, 943, 65, gold);
  } else {
    bg(iris);
    save();
    at(960, 536, 1, -.042);
    card(-818, -385, 1636, 770, 75, paper, 24);
    img("logo", -530, -327, 1060);
    text("Show it once.", 0, 106, 119);
    text("Let them try.", 0, 250, 119, iris);
    restore();
    spark(263, 316, 96, gold);
    spark(685, 83, 44, gold);
    spark(1645, 587, 105, gold);
    pointer(1472, 761, 3, 2.4, iris);
  }
}
#include "main.hpp"
