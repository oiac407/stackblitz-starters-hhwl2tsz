import { defineConfig } from "vite";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const rootDirectory = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        login: resolve(rootDirectory, "index.html"),
        home: resolve(rootDirectory, "home.html"),
        series: resolve(rootDirectory, "series.html"),
        seriesDetail: resolve(rootDirectory, "series-detail.html"),
        player: resolve(rootDirectory, "player.html"),
        profile: resolve(rootDirectory, "profile.html"),
        admin: resolve(rootDirectory, "admin.html")
      }
    }
  }
});
