import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// 相对路径：GitHub Pages（/kclip-studio/m/）和其他静态托管都能直接打开
export default defineConfig({ base: "./", plugins: [react()], build: { outDir: "dist", target: "es2020" } });
