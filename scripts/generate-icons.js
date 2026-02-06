const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const inputIcon = path.join(__dirname, '../public/icon-512.png');
const publicDir = path.join(__dirname, '../public');

async function generateIcons() {
  console.log('Generating icons...');

  // 192x192 PNG
  await sharp(inputIcon)
    .resize(192, 192)
    .png()
    .toFile(path.join(publicDir, 'icon-192.png'));
  console.log('Created icon-192.png');

  // 512x512 PNG (Overwrite the current one which is actually a 1024x1024 JPEG)
  await sharp(inputIcon)
    .resize(512, 512)
    .png()
    .toFile(path.join(publicDir, 'icon-512-new.png'));

  // Move it to icon-512.png
  fs.renameSync(path.join(publicDir, 'icon-512-new.png'), path.join(publicDir, 'icon-512.png'));
  console.log('Created icon-512.png');

  // 180x180 Apple Touch Icon
  await sharp(inputIcon)
    .resize(180, 180)
    .png()
    .toFile(path.join(publicDir, 'apple-touch-icon.png'));
  console.log('Created apple-touch-icon.png');

  // Maskable icon (usually needs some padding)
  await sharp(inputIcon)
    .resize(512, 512)
    .extend({
      top: 64,
      bottom: 64,
      left: 64,
      right: 64,
      background: { r: 255, g: 255, b: 255, alpha: 1 }
    })
    .resize(512, 512)
    .png()
    .toFile(path.join(publicDir, 'icon-maskable.png'));
  console.log('Created icon-maskable.png');
}

generateIcons().catch(err => {
  console.error('Error generating icons:', err);
  process.exit(1);
});
