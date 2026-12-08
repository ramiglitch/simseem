begin;
select plan(25);

insert into public.categories(id, name, slug, display_order) values
  ('10000000-0000-4000-8000-000000000001', 'Test category', 'test-category', 1);
insert into public.products(id, category_id, title, slug, price, stock_quantity, is_active, availability, author)
values ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001',
  'Transactional book', 'transactional-book', 700, 3, true, 'available', 'Test author');
insert into public.products(id, category_id, title, slug, price, stock_quantity, is_active, availability, author, is_demo)
values ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001',
  'DÉMO | Test book', 'demo-test-book', 500, 2, true, 'available', 'Demo author', true);
insert into public.products(id, category_id, title, slug, price, stock_quantity, is_active, availability, author, is_published)
values ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001',
  'Unpublished book', 'unpublished-book', 500, 2, true, 'available', 'Test author', false);
insert into auth.users(id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('30000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'admin@example.test', '', now(), now(), now()),
  ('30000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'shopper@example.test', '', now(), now(), now());
insert into public.admin_profiles(user_id, display_name)
values ('30000000-0000-4000-8000-000000000001', 'Test administrator');

set local role service_role;
select is(
  (public.create_checkout_order(
    '40000000-0000-4000-8000-000000000001', 'hash-a', 'Test Buyer', '+213555000001',
    'Tizi Ouzou', 'Tizi Ouzou', '1 Test Street, Tizi Ouzou', 'Ring the bell',
    '[{"productId":"20000000-0000-4000-8000-000000000001","quantity":2}]'::jsonb
  )->>'total')::bigint,
  1400::bigint,
  'order total uses database price and quantity with no configured delivery fee'
);
select is((select stock_quantity from public.products where id='20000000-0000-4000-8000-000000000001'), 1, 'stock is decremented atomically');
select is((select count(*)::integer from public.order_items), 1, 'order item snapshot is created');
select is((select product_title_snapshot from public.order_items limit 1), 'Transactional book', 'title is snapshotted');
select is((select product_author_snapshot from public.order_items limit 1), 'Test author', 'author is snapshotted');
select is((select author from public.order_items limit 1), 'Test author', 'Dashboard author field stores the order snapshot');
select is((select wilaya_snapshot from public.orders limit 1), 'Tizi Ouzou', 'wilaya is snapshotted');
select is((select notes from public.orders limit 1), 'Ring the bell', 'optional order notes are saved');
select is((select notification_status from public.orders limit 1), 'pending', 'notification starts pending');
select is(
  (public.create_checkout_order(
    '40000000-0000-4000-8000-000000000001', 'hash-a', 'Test Buyer', '+213555000001',
    'Tizi Ouzou', 'Tizi Ouzou', '1 Test Street, Tizi Ouzou', 'Ring the bell',
    '[{"productId":"20000000-0000-4000-8000-000000000001","quantity":2}]'::jsonb
  )->>'duplicate'), 'true', 'same idempotency request returns the saved order'
);
select throws_ok($$ select public.create_checkout_order(
  '40000000-0000-4000-8000-000000000001', 'different-hash', 'Test Buyer', '+213555000001',
  'Tizi Ouzou', 'Tizi Ouzou', '1 Test Street, Tizi Ouzou', null,
  '[{"productId":"20000000-0000-4000-8000-000000000001","quantity":2}]'::jsonb
) $$, '22023', 'Idempotency key conflict', 'same key cannot create a different order');
select throws_ok($$ select public.create_checkout_order(
  '40000000-0000-4000-8000-000000000002', 'hash-b', 'Test Buyer', '+213555000001',
  'Tizi Ouzou', 'Tizi Ouzou', '1 Test Street, Tizi Ouzou', null,
  '[{"productId":"20000000-0000-4000-8000-000000000001","quantity":2}]'::jsonb
) $$, 'P0001', 'Insufficient stock for Transactional book', 'checkout rejects insufficient inventory');
select throws_ok($$ select public.create_checkout_order(
  '40000000-0000-4000-8000-000000000003', 'hash-demo', 'Test Buyer', '+213555000001',
  'Tizi Ouzou', 'Tizi Ouzou', '1 Test Street, Tizi Ouzou', null,
  '[{"productId":"20000000-0000-4000-8000-000000000002","quantity":1}]'::jsonb
) $$, 'P0002', 'Product is unavailable', 'demo products cannot be purchased');
reset role;

set local role anon;
select is((select count(*)::integer from public.products where id='20000000-0000-4000-8000-000000000001'), 1, 'anonymous visitors can read published products');
select is((select count(*)::integer from public.products where id='20000000-0000-4000-8000-000000000003'), 0, 'anonymous visitors cannot read unpublished products');
select is((select count(*)::integer from public.categories where id='10000000-0000-4000-8000-000000000001'), 1, 'anonymous visitors can read active categories');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', '30000000-0000-4000-8000-000000000002', true);
select is((select count(*)::integer from public.orders), 0, 'non-admin cannot read customer orders');
select is((select count(*)::integer from public.customers), 0, 'non-admin cannot read customer records');
select set_config('request.jwt.claim.sub', '30000000-0000-4000-8000-000000000001', true);
select is((select count(*)::integer from public.orders), 1, 'administrator can read orders');
select lives_ok($$ update public.orders set status='confirmed' where idempotency_key='40000000-0000-4000-8000-000000000001' $$, 'administrator can confirm a pending order');
select throws_ok($$ update public.orders set status='delivered' where idempotency_key='40000000-0000-4000-8000-000000000001' $$, '22023', 'Invalid order status transition', 'invalid status jump is rejected');
select lives_ok($$ update public.orders set status='cancelled' where idempotency_key='40000000-0000-4000-8000-000000000001' $$, 'administrator can cancel a confirmed order');
reset role;
select is((select stock_quantity from public.products where id='20000000-0000-4000-8000-000000000001'), 3, 'cancellation restores reserved stock');
delete from public.products where id='20000000-0000-4000-8000-000000000001';
select is((select product_id from public.order_items limit 1), null, 'deleting a product preserves the order item snapshot');
select is((select product_title_snapshot from public.order_items limit 1), 'Transactional book', 'historical title remains after product deletion');

select * from finish();
rollback;
