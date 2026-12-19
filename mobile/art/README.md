# Cassandra's artwork

The original pictures of Cassandra, kept for making new icons, avatars, animations and
anything else. Nothing in this folder is built into the app or served by the site: make a
copy (cropped or resized) in `mobile/public/` or `mobile/src/assets/` and use that.

## rome/: the young Roman woman

Cassandra's long-time avatar on the site, and the source of the mobile app's current
pictures.

- `a-young-woman-from-ancient-rome.jpg`: the original (32 KB).
- `a-young-woman-from-ancient-rome-upscaled.png`: an upscaled copy (1.1 MB), the one to
  crop from.

Made from the upscaled copy so far (crop commands in `mobile/README.md`):

- home-screen icons `public/icon-*.png` and `public/apple-touch-icon.png` (head-and-shoulders crop);
- the link-preview picture and the in-app avatar, `src/assets/cassy-rome*.webp` (avatar crop).

## priestess/: the High Priestess

The project owner's own generated artwork, kept for switching back.

- `apple-touch-icon.png`: the home-screen icon.
- `cassy-card.jpg`: the link-preview picture.

The in-app versions are `src/assets/cassy-priestess*.webp`; to switch the avatar, change the
two imports in `src/components/CassyAvatar.vue`.
