int main(int argc, char **argv) {
  ifstream read("takes/reels");
  for (int &n : reels)
    read >> n;
  bool isWalk = string(argv[1]) == "walk";
  int count = (isWalk ? 55 : 36) * 60;
  bool still = argc > 2;
  if (still)
    count = argc - 2;
  const int batch = 12;
  vector<vector<unsigned char>> data(batch, vector<unsigned char>(1920 * 1080 * 4));
  for (int start = 0; start < count; start += batch) {
    int n = min(batch, count - start);
#pragma omp parallel for num_threads(5)
    for (int i = 0; i < n; i++) {
      auto s =
          cairo_image_surface_create_for_data(data[i].data(), CAIRO_FORMAT_RGB24, 1920, 1080, 1920 * 4);
      c = cairo_create(s);
      timecode = still ? atof(argv[start + i + 2]) : (start + i) / 60.;
      if (timecode < 0)
        cover(isWalk);
      else if (isWalk)
        walk(timecode);
      else
        launch(timecode);
      if (still)
        cairo_surface_write_to_png(
            s, ("review/" + string(argv[1]) + "-" + argv[start + i + 2] + ".png").c_str());
      cairo_destroy(c);
      cairo_surface_destroy(s);
    }
    if (!still)
      for (int i = 0; i < n; i++)
        fwrite(data[i].data(), 1, data[i].size(), stdout);
  }
}
