#include "draw.hpp"
#include <fstream>
#include <omp.h>
const Crop full{0, 0, 1360, 800}, stage{0, 196, 1360, 604}, play{198, 254, 964, 546},
    publishBox{362, 232, 636, 336}, shareBox{362, 163, 636, 474}, confirm{340, 190, 680, 420},
    create{424, 206, 512, 388};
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
  double x = index == 1 ? 928 : 384, y = 692;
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
    panel("view1", play, 0, 0, 1000);
    restore();
    pointer(1450 - 416 * smooth((t - 1) / 1.4), 821 - 114 * smooth((t - 1) / 1.4), t - 2.65, 1.3);
    spark(833, 202, 52, gold);
    spark(1620, 933, 56, iris);
  } else if (t < 5.95) {
    header(1, "Start a Demo in your project", t);
    double z = smooth((t - 3.85) / 1.15);
    screen(t < 5.45 ? "home" : "homeTip", tween(full, {838, 0, 522, 169}, z), 1470 - 360 * z, 960, 597, t,
           {{3.5, 935, 115}, {5.82, 1254, 117}}, t - 3.5);
  } else if (t < 9) {
    header(1, "Name the task you’ll teach", t);
    screen(t < 6.38   ? "new"
           : t < 8.53 ? typed("name", t - 6.38, 1.48, 13)
                      : "title26",
           create, 1030 + 45 * smooth((t - 6) / 3), 960, 598, t, {{6, 795, 399}, {8.88, 889, 556}},
           t - 5.95);
  } else if (t < 10.8) {
    header(2, "Add your first screen", t);
    screen("empty", {245, 301, 1086, 369}, 1580, 960, 593, t, {{9, 1010, 430}, {10.67, 786, 617}}, t - 9);
  } else if (t < 12.8) {
    header(2, "Choose Screenshot", t);
    screen("type", {361, 86, 638, 628}, 884, 960, 595, t, {{10.8, 617, 369}, {12.68, 842, 528}}, t - 10.8);
  } else if (t < 15.65) {
    header(2, "Pick an image from the project library", t);
    screen(t < 14.12 ? "library" : "selected", {202, 49, 956, 702}, 1190, 960, 596, t,
           {{12.8, 747, 536}, {14, 380, 395}, {15.53, 1112, 711}}, t - 12.8);
  } else if (t < 17.95) {
    header(2, "Give the screen a title and alt text", t);
    screen("add", {202, 30, 956, 742}, 1120, 960, 597, t, {{15.65, 677, 555}, {17.82, 1115, 734}},
           t - 15.65);
  } else if (t < 21.4) {
    header(2, "Repeat for each step of the booking", t);
    double a = t < 19.12 ? 17.95 : t < 20.24 ? 19.12 : 20.24;
    screen(a == 17.95 ? "first" : a == 19.12 ? "stage2" : "stage3", stage, 1760, 960, 598, t, {}, t - a);
  } else if (t < 25.6) {
    header(3, t < 23.45 ? "Select Add Guide" : "Point to the button viewers should click", t);
    double z = smooth((t - 23.56) / 1.06);
    Crop crop = tween({316, 192, 939, 608}, {336, 192, 903, 608}, z);
    screen(t < 22.96   ? "stage1"
           : t < 23.46 ? "guideTip"
                       : "guide",
           crop, 1430 + 105 * z, 960, 596, t, {{21.4, 750, 422}, {23.34, 443, 279}, {25.48, 522, 694}},
           t - 21.4);
  } else if (t < 31.6) {
    header(3, t < 28.5 ? "Write a short instruction" : "Choose Next Screen for each step", t);
    double z = smooth((t - 29.55) / 1.12);
    string name = t < 26.02   ? "place"
                  : t < 28.45 ? typed("words", t - 26.02, 2.2, 20)
                  : t < 29.6  ? "typed"
                  : t < 31.13 ? "next"
                              : "addTip";
    Crop crop = tween({920, 0, 440, 455}, {920, 0, 440, 800}, z);
    double x = mix(1410, 1420, z);
    screen(name, crop, 870 - 390 * z, x, 596, t,
           {{25.6, 1257, 235}, {29.48, 1167, 314}, {31.48, 1313, 761}}, t - 25.6);
    double a = smooth((t - 25.6) / .53);
    panel("pin", {358, 309, 856, 484}, 483 - 390 * (1 - a), 597, 846);
  } else if (t < 33.9) {
    header(3, "For the last guide, choose Finish", t);
    panel("pin3", {358, 286, 856, 484}, 483, 597, 846);
    screen("next3", {920, 0, 440, 501}, 745, 1410, 596, t, {}, t - 31.6);
  } else if (t < 35.65) {
    header(4, "Publish a saved version", t);
    screen("publish", {837, 0, 523, 146}, 1180, 960, 594, t, {{33.9, 940, 135}, {35.53, 1141, 107}},
           t - 33.9);
  } else if (t < 38) {
    header(4, "The Demo stays private until you share it", t);
    screen("pub", publishBox, 1320, 960, 599, t, {{35.65, 786, 432}, {37.88, 951, 529}}, t - 35.65);
  } else if (t < 40.05) {
    header(4, "Choose Share published copy", t);
    screen("published", shareBox, 1130, 960, 595, t, {{38, 777, 444}, {39.94, 953, 599}}, t - 38);
  } else if (t < 42.95) {
    header(4, "Create a link for your guests", t);
    auto image = t < 40.3 ? "share" : t < 41.97 ? typed("link", t - 40.3, 1.22, 10) : "named";
    screen(image, {340, 342, 680, 171}, 1320, 960, 436, t, {}, t - 40.05);
    screen(image, {340, 705, 680, 79}, 1320, 960, 757, t, {}, t - 40.14);
    cursor(t, {{40.05, 1336, 473}, {42.83, 1528, 759}});
  } else if (t < 45) {
    header(4, "Open the link to see what guests see", t);
    screen(t < 44.5 ? "shared" : "open", confirm, 1340, 960, 592, t, {{42.95, 909, 548}, {44.85, 800, 459}},
           t - 42.95);
  } else if (t < 51) {
    header(5, "Try the booking one click at a time", t);
    int i = t < 47.25 ? 0 : t < 49.1 ? 1 : 2;
    screen("view" + to_string(i + 1), play, 1510, 960, 595, t,
           {{45, 682, 532}, {47.13, 384, 692}, {48.98, 915, 692}, {50.88, 384, 692}}, t - 45, i);
  } else if (t < 52.55) {
    header(5, "Your interactive Demo is complete", t);
    screen("view4", {120, 212, 1120, 352}, 1510, 960, 593, t, {}, t - 51);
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
    phrase("Turn screenshots into interactive demos.", 960, 762, ink, 70, (t - 7.42) / .64, .5, 1650);
    spark(238, 300, 58 * a, gold);
    spark(1667, 497, 92 * a, iris);
    spark(1597, 281, 35 * a, gold);
  } else if (t < 13.95) {
    bg(lilac);
    double d = t - 10;
    phrase("Start with your screenshots.", 960, 154, ink, 93, (d + .09) / .56);
    for (int i = 0; i < 3; i++) {
      int j = (i + 1) % 3;
      double a = ease((d - i * .21) / .98);
      double out = smooth((d - 2.77) / .95);
      save();
      at(960 + (j == 1   ? -532
                : j == 2 ? 532
                         : 0) *
                   (1 + .97 * out),
         653 + (j ? 0 : 44) + 872 * (1 - a) - 51 * out, (.93 + .07 * a) * (j ? 1 : 1 + .45 * out),
         (j == 1   ? -.114
          : j == 2 ? .114
                   : 0) *
             (1 - out));
      panel("stage" + to_string(j + 1), Crop{357, 309, 858, 484}, 0, 0, 934);
      restore();
    }
  } else if (t < 18.42) {
    bg(ink);
    double d = t - 13.95;
    double z = smooth((d - 1.85) / 1.02);
    text(d < 1.85 ? "Add a guide." : "Put it right where they click.", 960, 101, 73, white, .5, 1600);
    // The camera pulls out from the active tool to its target.
    Crop crop = tween({341, 196, 570, 108}, {331, 191, 905, 609}, z);
    screen(d < 1.24   ? "stage1"
           : d < 1.84 ? "guideTip"
           : d < 3.85 ? "guide"
                      : "pin",
           crop, 1420 - 172 * z, 960, 602, t, {{13.95, 566, 270}, {15.55, 442, 279}, {17.69, 522, 694}}, d);
  } else if (t < 21.96) {
    bg(lilac);
    double d = t - 18.42;
    phrase("Tell them", 103, 380, ink, 112, (d + .15) / .62, 0, 740);
    phrase("what’s next.", 103, 532, iris, 112, d / .65, 0, 740);
    spark(270, 801, 70, gold);
    spark(750, 235, 49, iris);
    string image = d < .3 ? "place" : d < 2.3 ? typed("words", d - .3, 1.61, 20) : "next";
    screen(image, {920, 0, 440, 454}, 808, 1385, 544, t, {{18.42, 1276, 251}, {20.62, 1164, 313}}, d);
  } else if (t < 25.65) {
    bg(iris);
    double a = smooth((t - 23.24) / .63);
    text(t < 23.55 ? "Publish a version." : "Share a link.", 960, 143, 88, white);
    if (a < 1)
      screen("pub", publishBox, 1300, 960 - 1750 * a, 627, t, {{21.96, 707, 438}, {23.13, 953, 531}},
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
           {{25.65, 649, 492}, {27.98, 384, 692}, {30.08, 915, 692}, {32.11, 384, 692}}, d, i);
  } else
    finalCard(t - 32.35, false);
  for (double a : {6.85, 10., 13.95, 25.65, 32.35})
    wipe(t, a, a == 21.96 || a == 25.65 ? ink : iris);
}
void cover(bool tutorial) {
  if (tutorial) {
    bg(lilac);
    img("logo", 88, 104, 495);
    text("Build a", 108, 408, 129, ink, 0);
    text("clickable", 108, 560, 129, iris, 0);
    text("Demo.", 108, 712, 129, ink, 0);
    badge("Step by step", 313, 920, 407);
    save();
    at(1359, 546, 1, .055);
    card(-475, -310, 950, 650, 30, gold);
    restore();
    panel("stage1", {338, 193, 896, 607}, 1345, 524, 974);
    pointer(1063, 731, 0, 1.6);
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
