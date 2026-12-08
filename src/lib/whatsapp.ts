import "server-only";

type NotificationOrder = {
  order_number: string;
  subtotal: number;
  delivery_fee: number;
  total: number;
  customer_name: string;
  customer_phone: string;
  delivery_address: string;
  wilaya_snapshot: string | null;
  commune_snapshot: string | null;
  notes: string | null;
  order_items: { product_title_snapshot: string; product_author_snapshot: string | null; quantity: number; unit_price: number }[];
};

export async function sendOrderNotification(order: NotificationOrder) {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const adminPhone = process.env.WHATSAPP_ADMIN_PHONE;
  const templateName = process.env.WHATSAPP_ORDER_TEMPLATE;
  const language = process.env.WHATSAPP_TEMPLATE_LANGUAGE ?? "fr";
  const version = process.env.WHATSAPP_API_VERSION;
  if (!token || !phoneNumberId || !adminPhone || !templateName || !version) {
    throw new Error("WhatsApp is not configured. Set all WHATSAPP_* environment variables and an approved utility template.");
  }
  const books = order.order_items.map((item) => `${item.product_title_snapshot}${item.product_author_snapshot ? ` — ${item.product_author_snapshot}` : ""} × ${item.quantity} (${(item.unit_price * item.quantity).toLocaleString("fr-FR")} DZD)`).join("; ");
  if (books.length > 1024) throw new Error("Order item summary exceeds the WhatsApp template field limit.");
  const address = [order.wilaya_snapshot && `Wilaya: ${order.wilaya_snapshot}`, order.commune_snapshot && `Commune: ${order.commune_snapshot}`, order.delivery_address, order.notes && `Notes: ${order.notes}`].filter(Boolean).join(" · ");
  if (address.length > 1024) throw new Error("Order delivery summary exceeds the WhatsApp template field limit.");
  const params = [order.order_number, order.customer_name, order.customer_phone,
    address, books, `${order.total.toLocaleString("fr-FR")} DZD`];
  const response = await fetch(`https://graph.facebook.com/${encodeURIComponent(version)}/${encodeURIComponent(phoneNumberId)}/messages`, {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(10_000),
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to: adminPhone, type: "template",
      template: { name: templateName, language: { code: language }, components: [{ type: "body", parameters: params.map((text) => ({ type: "text", text })) }] } }),
  });
  if (!response.ok) throw new Error(`WhatsApp Cloud API returned HTTP ${response.status}`);
}
