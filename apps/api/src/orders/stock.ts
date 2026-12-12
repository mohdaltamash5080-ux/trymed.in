import { PoolClient } from 'pg';

/** Releases a reservation (not yet confirmed) or restores deducted stock (confirmed order), keeping a stock history. */
export async function releaseStock(c: PoolClient, orderId: string, actor: string | null, restoreDeducted: boolean, reason = 'Order cancelled: stock restored') {
  const items = (await c.query(`SELECT inventory_id, quantity FROM order_items WHERE order_id=$1`, [orderId])).rows;
  for (const i of items) {
    if (restoreDeducted) {
      const r = (await c.query(`UPDATE pharmacy_inventory SET quantity = quantity + $2 WHERE id=$1 RETURNING quantity`, [i.inventory_id, i.quantity])).rows[0];
      await c.query(`INSERT INTO stock_adjustments (inventory_id, delta, quantity_after, reason, actor_user_id) VALUES ($1,$2,$3,$4,$5)`, [i.inventory_id, i.quantity, r.quantity, reason, actor]);
    } else {
      await c.query(`UPDATE pharmacy_inventory SET reserved_quantity = GREATEST(0, reserved_quantity - $2) WHERE id=$1`, [i.inventory_id, i.quantity]);
    }
  }
}
