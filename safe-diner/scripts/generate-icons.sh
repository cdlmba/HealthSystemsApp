#!/bin/sh
# Regenerates Safe Diner's PNG app icons from the SVG sources. Requires ImageMagick.
set -e
cd "$(dirname "$0")/../public"
magick -background none -density 384 icon.svg -resize 192x192 pwa-192x192.png
magick -background none -density 384 icon.svg -resize 512x512 pwa-512x512.png
magick -background '#c2410c' -density 384 icon.svg -flatten -resize 180x180 apple-touch-icon.png
magick -background none -density 384 maskable.svg -resize 512x512 maskable-512x512.png
