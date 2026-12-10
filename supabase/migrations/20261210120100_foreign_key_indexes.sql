-- Index couvrant les clés étrangères signalées par l'audit de performance Supabase
-- (lint 0001 unindexed_foreign_keys, 2026-12-10). Ils évitent un parcours complet de la
-- table enfant lors des jointures et des suppressions ou mises à jour du parent.
create index if not exists addresses_delivery_zone_idx on public.addresses (delivery_zone_id);
create index if not exists orders_delivery_zone_idx on public.orders (delivery_zone_id);
create index if not exists product_images_variant_idx on public.product_images (variant_id);
create index if not exists promo_codes_promotion_idx on public.promo_codes (promotion_id);
create index if not exists return_items_order_item_idx on public.return_items (order_item_id);
create index if not exists role_permissions_permission_idx on public.role_permissions (permission_code);
create index if not exists wishlist_items_product_idx on public.wishlist_items (product_id);
