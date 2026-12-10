-- Mode de présentation des images produit, mesuré à l'import (scripts/catalog/classify-images.py) :
--   packshot : fond clair uniforme → fondu dans une plaque, produit entier visible ;
--   scene    : photo en situation → cadrée en plein format.
alter table public.product_images
  add column presentation text not null default 'packshot'
    check (presentation in ('packshot', 'scene'));
