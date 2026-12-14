const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { bad } = require('../utils/http');

const ROOT = path.join(__dirname, '..', '..', 'uploads');

const IMAGE = { mimes: ['image/jpeg', 'image/png', 'image/webp'], exts: ['.jpg', '.jpeg', '.png', '.webp'] };
const REPORT = { mimes: ['application/pdf', 'image/jpeg', 'image/png'], exts: ['.pdf', '.jpg', '.jpeg', '.png'] };

function uploader(folder, kind = IMAGE, maxMb = 5) {
  const dir = path.join(ROOT, folder);
  fs.mkdirSync(dir, { recursive: true });
  return multer({
    storage: multer.diskStorage({
      destination: dir,
      filename: (_req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${path.extname(file.originalname).toLowerCase()}`),
    }),
    limits: { fileSize: maxMb * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      if (kind.mimes.includes(file.mimetype) && kind.exts.includes(ext)) return cb(null, true);
      cb(bad(`Invalid file type. Allowed: ${kind.exts.join(', ')} (max ${maxMb} MB)`));
    },
  });
}

const fileUrl = (folder, file) => (file ? `/uploads/${folder}/${file.filename}` : null);

module.exports = { uploader, fileUrl, IMAGE, REPORT };
