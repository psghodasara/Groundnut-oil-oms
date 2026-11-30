require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const { PrismaClient } = require('@prisma/client');

const app = express();
const prisma = new PrismaClient();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function parseDateOnly(dateStr) {
  if (!dateStr) return null;
  const clean = String(dateStr).split('T')[0];
  return new Date(`${clean}T00:00:00.000Z`);
}

function formatRoundDate(dateObj) {
  if (!dateObj) return '';
  const d = new Date(dateObj);
  if (isNaN(d.getTime())) return '';
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = d.getUTCFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

function formatRoundLabel(name, roundDate) {
  const dStr = formatRoundDate(roundDate);
  return dStr ? `${name} (${dStr})` : name;
}

async function seedDefaults() {
  try {
    const pmCount = await prisma.paymentMethod.count();
    if (pmCount === 0) {
      await prisma.paymentMethod.createMany({
        data: [{ name: 'Cash' }, { name: 'GPay' }, { name: 'Bank Transfer' }],
      });
    }
    const defaultLot = await prisma.purchaseLot.findFirst({ where: { isDefault: true } });
    if (!defaultLot) {
      const latest = await prisma.purchaseLot.findFirst({
        orderBy: [{ purchaseDate: 'desc' }, { id: 'desc' }],
      });
      if (latest) {
        await prisma.purchaseLot.update({
          where: { id: latest.id },
          data: { isDefault: true },
        });
      }
    }
  } catch (e) {
    console.error('Seed defaults check:', e.message);
  }
}
seedDefaults();

// ==========================================
// 1. LOCALITY MASTER ROUTES
// ==========================================
app.get('/api/localities', async (req, res) => {
  try {
    const localities = await prisma.locality.findMany({
      orderBy: { name: 'asc' },
    });
    res.json(localities);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/localities', async (req, res) => {
  try {
    const { name } = req.body;
    if (!name || !name.trim()) return res.status(400).json({ error: 'Locality name is required' });
    const locality = await prisma.locality.create({
      data: { name: name.trim() },
    });
    res.json(locality);
  } catch (err) {
    res.status(400).json({ error: 'Locality already exists or invalid data' });
  }
});

app.put('/api/localities/:id', async (req, res) => {
  try {
    const { name } = req.body;
    const locality = await prisma.locality.update({
      where: { id: Number(req.params.id) },
      data: { name: name.trim() },
    });
    res.json(locality);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ==========================================
// 2. DELIVERY ROUND MASTER ROUTES (WITH DATE)
// ==========================================
app.get('/api/rounds', async (req, res) => {
  try {
    const rounds = await prisma.deliveryRound.findMany({
      orderBy: [{ roundDate: 'desc' }, { name: 'asc' }],
    });
    const formatted = rounds.map((r) => ({
      ...r,
      label: formatRoundLabel(r.name, r.roundDate),
    }));
    res.json(formatted);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/rounds', async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    const roundDate = parseDateOnly(req.body.roundDate);
    if (!name) return res.status(400).json({ error: 'Round name is required' });
    if (name.length > 15) return res.status(400).json({ error: 'Round name must be 15 characters or less' });
    if (!roundDate) return res.status(400).json({ error: 'Round date is required' });

    const created = await prisma.deliveryRound.create({
      data: { name, roundDate },
    });
    res.json({
      ...created,
      label: formatRoundLabel(created.name, created.roundDate),
    });
  } catch (err) {
    if (err.code === 'P2002') {
      return res.status(400).json({ error: 'A round with this name and date already exists' });
    }
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/rounds/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const newName = String(req.body.name || '').trim();
    const newDate = parseDateOnly(req.body.roundDate);
    if (!newName) return res.status(400).json({ error: 'Round name is required' });
    if (newName.length > 15) return res.status(400).json({ error: 'Round name must be 15 characters or less' });
    if (!newDate) return res.status(400).json({ error: 'Round date is required' });

    const existing = await prisma.deliveryRound.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Round not found' });

    const oldLabel = formatRoundLabel(existing.name, existing.roundDate);
    const newLabel = formatRoundLabel(newName, newDate);

    const [updated] = await prisma.$transaction([
      prisma.deliveryRound.update({
        where: { id },
        data: { name: newName, roundDate: newDate },
      }),
      prisma.order.updateMany({
        where: { deliveryRound: oldLabel },
        data: { deliveryRound: newLabel, deliveryDate: newDate },
      }),
    ]);

    res.json({
      ...updated,
      label: newLabel,
    });
  } catch (err) {
    if (err.code === 'P2002') {
      return res.status(400).json({ error: 'A round with this name and date already exists' });
    }
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/rounds/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = await prisma.deliveryRound.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Round not found' });

    const oldLabel = formatRoundLabel(existing.name, existing.roundDate);

    await prisma.$transaction([
      prisma.order.updateMany({
        where: { deliveryRound: oldLabel },
        data: { deliveryRound: null },
      }),
      prisma.deliveryRound.delete({ where: { id } }),
    ]);

    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ==========================================
// 3. PAYMENT METHOD MASTER ROUTES
// ==========================================
app.get('/api/payment-methods', async (req, res) => {
  try {
    const methods = await prisma.paymentMethod.findMany({
      orderBy: { id: 'asc' },
    });
    res.json(methods);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/payment-methods', async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    if (!name) return res.status(400).json({ error: 'Payment method name is required' });
    const method = await prisma.paymentMethod.create({ data: { name } });
    res.json(method);
  } catch (err) {
    if (err.code === 'P2002') {
      return res.status(400).json({ error: 'Payment method already exists' });
    }
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/payment-methods/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const newName = String(req.body.name || '').trim();
    if (!newName) return res.status(400).json({ error: 'Payment method name is required' });

    const existing = await prisma.paymentMethod.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Payment method not found' });

    const [updated] = await prisma.$transaction([
      prisma.paymentMethod.update({ where: { id }, data: { name: newName } }),
      prisma.orderPayment.updateMany({
        where: { mode: existing.name },
        data: { mode: newName },
      }),
    ]);

    res.json(updated);
  } catch (err) {
    if (err.code === 'P2002') {
      return res.status(400).json({ error: 'Payment method already exists' });
    }
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/payment-methods/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    await prisma.paymentMethod.delete({ where: { id } });
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ==========================================
// 4. CUSTOMER MASTER ROUTES
// ==========================================
app.get('/api/customers', async (req, res) => {
  try {
    const customers = await prisma.customer.findMany({
      include: { locality: true },
      orderBy: { name: 'asc' },
    });
    res.json(customers);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/customers', async (req, res) => {
  try {
    const { name, mobileNo, addressLine1, addressLine2, addressLine3, addressLine4, localityId } = req.body;
    if (!name || !mobileNo || !localityId) {
      return res.status(400).json({ error: 'Name, Mobile Number, and Locality are required' });
    }
    const customer = await prisma.customer.create({
      data: {
        name: name.trim(),
        mobileNo: mobileNo.trim(),
        addressLine1: addressLine1?.trim() || null,
        addressLine2: addressLine2?.trim() || null,
        addressLine3: addressLine3?.trim() || null,
        addressLine4: addressLine4?.trim() || null,
        localityId: Number(localityId),
      },
      include: { locality: true },
    });
    res.json(customer);
  } catch (err) {
    if (err.code === 'P2002') {
      return res.status(400).json({ error: 'A customer with this mobile number already exists' });
    }
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/customers/:id', async (req, res) => {
  try {
    const { name, mobileNo, addressLine1, addressLine2, addressLine3, addressLine4, localityId } = req.body;
    const customer = await prisma.customer.update({
      where: { id: Number(req.params.id) },
      data: {
        name: name.trim(),
        mobileNo: mobileNo.trim(),
        addressLine1: addressLine1?.trim() || null,
        addressLine2: addressLine2?.trim() || null,
        addressLine3: addressLine3?.trim() || null,
        addressLine4: addressLine4?.trim() || null,
        localityId: Number(localityId),
      },
      include: { locality: true },
    });
    res.json(customer);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ==========================================
// 5. PURCHASE LOT & EXPENSE ROUTES
// ==========================================
app.get('/api/lots', async (req, res) => {
  try {
    const lots = await prisma.purchaseLot.findMany({
      include: {
        expenses: true,
        orders: true,
      },
      orderBy: [{ isDefault: 'desc' }, { purchaseDate: 'desc' }, { id: 'desc' }],
    });

    const enriched = lots.map((lot) => {
      const totalExpenses = lot.expenses.reduce((sum, e) => sum + e.amount, 0);
      const totalLandedCost = lot.totalQty * lot.buyPrice + totalExpenses;
      const trueCostPerUnit = lot.totalQty > 0 ? Math.round(totalLandedCost / lot.totalQty) : 0;
      const soldQty = lot.orders.reduce((sum, o) => sum + o.qty, 0);
      const remainingStock = lot.totalQty - soldQty;
      const totalRevenue = lot.orders.reduce((sum, o) => sum + o.qty * o.unitPrice, 0);
      const netProfit = totalRevenue - soldQty * trueCostPerUnit;

      return {
        ...lot,
        totalExpenses,
        totalLandedCost,
        trueCostPerUnit,
        soldQty,
        remainingStock,
        totalRevenue,
        netProfit,
      };
    });

    res.json(enriched);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/lots', async (req, res) => {
  try {
    const { lotCode, purchaseDate, totalQty, buyPrice, sellPrice, setAsDefault } = req.body;
    const makeDefault = setAsDefault !== false; // Default true when adding a new lot

    if (makeDefault) {
      await prisma.purchaseLot.updateMany({ data: { isDefault: false } });
    }

    const lot = await prisma.purchaseLot.create({
      data: {
        lotCode: lotCode.trim(),
        purchaseDate: parseDateOnly(purchaseDate) || new Date(),
        totalQty: Number(totalQty),
        buyPrice: Number(buyPrice),
        sellPrice: Number(sellPrice),
        isDefault: makeDefault,
      },
    });
    res.json(lot);
  } catch (err) {
    res.status(400).json({ error: 'Lot Code must be unique and all fields valid' });
  }
});

app.put('/api/lots/:id', async (req, res) => {
  try {
    const { lotCode, purchaseDate, totalQty, buyPrice, sellPrice } = req.body;
    const lot = await prisma.purchaseLot.update({
      where: { id: Number(req.params.id) },
      data: {
        lotCode: lotCode.trim(),
        purchaseDate: parseDateOnly(purchaseDate),
        totalQty: Number(totalQty),
        buyPrice: Number(buyPrice),
        sellPrice: Number(sellPrice),
      },
    });
    res.json(lot);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.patch('/api/lots/:id/set-default', async (req, res) => {
  try {
    const id = Number(req.params.id);
    await prisma.$transaction([
      prisma.purchaseLot.updateMany({ data: { isDefault: false } }),
      prisma.purchaseLot.update({ where: { id }, data: { isDefault: true } }),
    ]);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/lots/:id/expenses', async (req, res) => {
  try {
    const { description, amount } = req.body;
    const expense = await prisma.purchaseExpense.create({
      data: {
        purchaseLotId: Number(req.params.id),
        description: description.trim(),
        amount: Number(amount),
      },
    });
    res.json(expense);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/expenses/:id', async (req, res) => {
  try {
    await prisma.purchaseExpense.delete({
      where: { id: Number(req.params.id) },
    });
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ==========================================
// 6. ORDERS, PAYMENTS & CONFIRMATION ROUTES
// ==========================================
function enrichOrder(o) {
  const totalAmount = o.qty * o.unitPrice;
  const totalPaid = o.payments.reduce((s, p) => s + p.amount, 0);
  const confirmedPaid = o.payments.filter((p) => p.isConfirmed).reduce((s, p) => s + p.amount, 0);
  const balanceDue = Math.max(0, totalAmount - totalPaid);

  let paymentStatus = 'Unpaid';
  if (totalPaid >= totalAmount && totalAmount > 0) paymentStatus = 'Paid';
  else if (totalPaid > 0) paymentStatus = 'Partial';

  const allPaymentsConfirmed =
    paymentStatus === 'Paid' && o.payments.length > 0 && o.payments.every((p) => p.isConfirmed);

  // Latest payment date timestamp (for sorting by payment date)
  const latestPaymentDate =
    o.payments.length > 0
      ? o.payments.reduce((max, p) => (new Date(p.paymentDate) > new Date(max) ? p.paymentDate : max), o.payments[0].paymentDate)
      : null;

  let stageCode = 1;
  if (o.deliveryStatus === 'Delivered' && allPaymentsConfirmed) {
    stageCode = 6;
  } else if (o.deliveryStatus === 'Pending' && allPaymentsConfirmed) {
    stageCode = 5;
  } else if (paymentStatus === 'Paid' && !allPaymentsConfirmed) {
    stageCode = 4;
  } else if (o.deliveryStatus === 'Delivered') {
    stageCode = 3;
  } else if (o.deliveryRound) {
    stageCode = 2;
  } else {
    stageCode = 1;
  }

  return {
    ...o,
    totalAmount,
    totalPaid,
    confirmedPaid,
    balanceDue,
    paymentStatus,
    allPaymentsConfirmed,
    latestPaymentDate,
    stageCode,
  };
}

app.get('/api/orders', async (req, res) => {
  try {
    const orders = await prisma.order.findMany({
      include: {
        customer: { include: { locality: true } },
        purchaseLot: true,
        payments: { orderBy: { paymentDate: 'asc' } },
      },
      orderBy: [{ orderDate: 'desc' }, { id: 'desc' }],
    });
    res.json(orders.map(enrichOrder));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/orders', async (req, res) => {
  try {
    const {
      customerId,
      purchaseLotId,
      qty,
      unitPrice,
      orderDate,
      deliveryDate,
      deliveryRound,
      payments,
    } = req.body;

    const validPayments = (payments || [])
      .filter((p) => Number(p.amount) > 0)
      .map((p) => ({
        paymentDate: parseDateOnly(p.paymentDate) || new Date(),
        mode: p.mode || 'Cash',
        amount: Number(p.amount),
        isConfirmed: Boolean(p.isConfirmed),
        confirmedAt: p.isConfirmed ? new Date() : null,
      }));

    let resolvedDeliveryDate = parseDateOnly(deliveryDate);
    if (!resolvedDeliveryDate && deliveryRound) {
      const m = String(deliveryRound).match(/\((\d{2})-(\d{2})-(\d{4})\)/);
      if (m) {
        resolvedDeliveryDate = parseDateOnly(`${m[3]}-${m[2]}-${m[1]}`);
      }
    }

    const order = await prisma.order.create({
      data: {
        customerId: Number(customerId),
        purchaseLotId: Number(purchaseLotId),
        qty: Number(qty),
        unitPrice: Number(unitPrice),
        orderDate: parseDateOnly(orderDate) || new Date(),
        deliveryDate: resolvedDeliveryDate,
        deliveryRound: deliveryRound ? String(deliveryRound).trim() : null,
        deliveryStatus: 'Pending',
        payments: {
          create: validPayments,
        },
      },
      include: {
        customer: { include: { locality: true } },
        purchaseLot: true,
        payments: true,
      },
    });

    res.json(enrichOrder(order));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/orders/:id', async (req, res) => {
  try {
    const {
      purchaseLotId,
      qty,
      unitPrice,
      orderDate,
      deliveryDate,
      deliveryRound,
      deliveryStatus,
    } = req.body;

    const order = await prisma.order.update({
      where: { id: Number(req.params.id) },
      data: {
        purchaseLotId: Number(purchaseLotId),
        qty: Number(qty),
        unitPrice: Number(unitPrice),
        orderDate: parseDateOnly(orderDate),
        deliveryDate: parseDateOnly(deliveryDate),
        deliveryRound: deliveryRound ? String(deliveryRound).trim() : null,
        deliveryStatus: deliveryStatus || 'Pending',
      },
      include: {
        customer: { include: { locality: true } },
        purchaseLot: true,
        payments: true,
      },
    });
    res.json(enrichOrder(order));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/orders/:id', async (req, res) => {
  try {
    await prisma.order.delete({
      where: { id: Number(req.params.id) },
    });
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.patch('/api/orders/:id/deliver', async (req, res) => {
  try {
    const { deliveryStatus, deliveryDate } = req.body;
    const order = await prisma.order.update({
      where: { id: Number(req.params.id) },
      data: {
        deliveryStatus: deliveryStatus || 'Delivered',
        deliveryDate: deliveryDate ? parseDateOnly(deliveryDate) : new Date(),
      },
    });
    res.json(order);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.patch('/api/orders/assign-round', async (req, res) => {
  try {
    const { orderIds, deliveryRound, deliveryDate } = req.body;
    if (!Array.isArray(orderIds) || orderIds.length === 0) {
      return res.status(400).json({ error: 'No orders selected' });
    }

    const cleanRound = deliveryRound ? String(deliveryRound).trim() : null;
    const updateData = { deliveryRound: cleanRound };

    if (deliveryDate) {
      updateData.deliveryDate = parseDateOnly(deliveryDate);
    } else if (cleanRound) {
      const m = cleanRound.match(/\((\d{2})-(\d{2})-(\d{4})\)/);
      if (m) {
        updateData.deliveryDate = parseDateOnly(`${m[3]}-${m[2]}-${m[1]}`);
      }
    }

    await prisma.order.updateMany({
      where: { id: { in: orderIds.map(Number) } },
      data: updateData,
    });

    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Add additional payment to an existing order
app.post('/api/orders/:id/payments', async (req, res) => {
  try {
    const { paymentDate, mode, amount } = req.body;
    if (!amount || Number(amount) <= 0) {
      return res.status(400).json({ error: 'Payment amount must be greater than 0' });
    }
    const payment = await prisma.orderPayment.create({
      data: {
        orderId: Number(req.params.id),
        paymentDate: parseDateOnly(paymentDate) || new Date(),
        mode: mode || 'Cash',
        amount: Number(amount),
        isConfirmed: false,
      },
    });
    res.json(payment);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Edit individual payment entry
app.put('/api/payments/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = await prisma.orderPayment.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Payment not found' });

    const newMode = req.body.mode ? String(req.body.mode).trim() : existing.mode;
    const newAmount = req.body.amount !== undefined ? Number(req.body.amount) : existing.amount;
    const newDate = req.body.paymentDate ? parseDateOnly(req.body.paymentDate) : existing.paymentDate;

    if (!newAmount || newAmount <= 0) {
      return res.status(400).json({ error: 'Payment amount must be greater than 0' });
    }

    // Reset confirmation if mode or amount changed
    const modeOrAmountChanged = newMode !== existing.mode || newAmount !== existing.amount;
    const isConfirmed = modeOrAmountChanged ? false : existing.isConfirmed;

    const updated = await prisma.orderPayment.update({
      where: { id },
      data: {
        paymentDate: newDate,
        mode: newMode,
        amount: newAmount,
        isConfirmed,
        confirmedAt: isConfirmed ? existing.confirmedAt : null,
      },
    });
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Delete individual payment entry
app.delete('/api/payments/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    await prisma.orderPayment.delete({ where: { id } });
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Confirm / Unconfirm receipt of payment on receiver side
app.patch('/api/payments/:id/confirm', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const isConfirmed = req.body.isConfirmed !== undefined ? Boolean(req.body.isConfirmed) : true;
    const payment = await prisma.orderPayment.update({
      where: { id },
      data: {
        isConfirmed,
        confirmedAt: isConfirmed ? new Date() : null,
      },
    });
    res.json(payment);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Get all payments (for Collections Summary screen)
app.get('/api/payments', async (req, res) => {
  try {
    const payments = await prisma.orderPayment.findMany({
      include: {
        order: {
          include: {
            customer: { include: { locality: true } },
            purchaseLot: true,
          },
        },
      },
      orderBy: [{ paymentDate: 'desc' }, { id: 'desc' }],
    });
    res.json(payments);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Groundnut Oil OMS running at http://localhost:${PORT}`);
});