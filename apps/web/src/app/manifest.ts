import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Tân Phương Nam Hotel',
    short_name: 'TPN Lễ tân',
    description: 'Hệ thống quản lý lễ tân và thu ngân khách sạn Tân Phương Nam Đà Nẵng',
    start_url: '/frontdesk',
    scope: '/',
    display: 'standalone',
    background_color: '#f4f6f8',
    theme_color: '#c84b18',
    lang: 'vi',
    icons: [
      {
        src: '/icons/icon-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-maskable-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/icons/icon-maskable-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
