import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig(({ mode }) => {
  const isSingleFile = mode === 'singlefile';

  return {
    plugins: [
      react(),
      tailwindcss(),
      ...(isSingleFile ? [viteSingleFile()] : []),
    ],
    build: {
      target: 'es2020',
      cssCodeSplit: !isSingleFile,
      ...(isSingleFile
        ? { assetsInlineLimit: 100000000 }
        : {
            rolldownOptions: {
              output: {
                codeSplitting: {
                  groups: [
                    {
                      name: 'vendor-react',
                      test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                      priority: 50,
                    },
                    {
                      name: 'vendor-3d',
                      test: /[\\/]node_modules[\\/](three|@pixiv[\\/]three-vrm)[\\/]/,
                      priority: 40,
                    },
                    {
                      name: 'vendor-icons',
                      test: /[\\/]node_modules[\\/]lucide-react[\\/]/,
                      priority: 35,
                    },
                    {
                      name: 'vendor-flow',
                      test: /[\\/]node_modules[\\/](@xyflow[\\/]react|@xyflow[\\/]system)[\\/]/,
                      priority: 30,
                    },
                    {
                      name: 'vendor-media',
                      test: /[\\/]node_modules[\\/](mediabunny|gifenc)[\\/]/,
                      priority: 25,
                    },
                  ],
                },
              },
            },
          }),
    },
  };
});
