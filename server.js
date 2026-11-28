require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Helper to parse dd-mm-yyyy or ISO date strings safely
function parseDate(dateStr) {
  if (!dateStr) return null;
  if (dateStr.includes('-') && dateStr.split('-')[0].length === 2) {
    const [dd, mm, yyyy] = dateStr.split('-');
    return new Date(`${yyyy}-${mm}-${dd}T00:00:00.000Z`);
  }
  return new Date(dateStr);
}

// ==========================================
// 1. LOCALITY MASTER API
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
    const locality = await prisma.locality.create({
      data: { name: name.trim() },
    });
    res.status(201).json(locality);
  } catch (err) {
    res.status(400).json({ error: 'Locality already exists or invalid input.' });
  }
});

app.put('/api/localities/:id', async (req, res) => {
  try {
    const locality = await prisma.locality.update({
      where: { id: Number(req.params.id) },
      data: { name: req.body.name.trim() },
    });
    res.json(locality);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ==========================================
// 2. CUSTOMER MASTER API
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
    res.status(201).json(customer);
  } catch (err) {
    res.status(400).json({ error: 'Mobile number already registered or invalid data.' });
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
// 3. PURCHASE LOT & EXPENSE MASTER API
// ==========================================
app.get('/api/lots', async (req, res) => {
  try {
    const lots = await prisma.purchaseLot.findMany({
      include: {
        expenses: true,
        orders: { select: { qty: true, unitPrice: true } },
      },
      orderBy: { id: 'desc' },
    });

    const enrichedLots = lots.map((lot) => {
      const totalExpenses = lot.expenses.reduce((sum, e) => sum + e.amount, 0);
      const totalLandedCost = lot.totalQty * lot.buyPrice + totalExpenses;
      const trueCostPerUnit = lot.totalQty > 0 ? +(totalLandedCost / lot.totalQty).toFixed(2) : 0;
      const soldQty = lot.orders.reduce((sum, o) => sum + o.qty, 0);
      const remainingStock = lot.totalQty - soldQty;
      const totalRevenue = lot.orders.reduce((sum, o) => sum + o.qty * o.unitPrice, 0);
      const netProfit = totalRevenue - totalLandedCost;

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

    res.json(enrichedLots);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/lots', async (req, res) => {
  try {
    const { lotCode, purchaseDate, totalQty, buyPrice, sellPrice } = req.body;
    const lot = await prisma.purchaseLot.create({
      data: {
        lotCode: lotCode.trim(),
        purchaseDate: purchaseDate ? parseDate(purchaseDate) : new Date(),
        totalQty: Number(totalQty),
        buyPrice: Number(buyPrice),
        sellPrice: Number(sellPrice),
      },
    });
    res.status(201).json(lot);
  } catch (err) {
    res.status(400).json({ error: 'Lot code must be unique.' });
  }
});

app.put('/api/lots/:id', async (req, res) => {
  try {
    const { lotCode, purchaseDate, totalQty, buyPrice, sellPrice } = req.body;
    const lot = await prisma.purchaseLot.update({
      where: { id: Number(req.params.id) },
      data: {
        lotCode: lotCode.trim(),
        purchaseDate: purchaseDate ? parseDate(purchaseDate) : undefined,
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

app.post('/api/lots/:id/expenses', async (req, res) => {
  try {
    const expense = await prisma.purchaseExpense.create({
      data: {
        purchaseLotId: Number(req.params.id),
        description: req.body.description.trim(),
        amount: Number(req.body.amount),
      },
    });
    res.status(201).json(expense);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/expenses/:id', async (req, res) => {
  try {
    await prisma.purchaseExpense.delete({ where: { id: Number(req.params.id) } });
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ==========================================
// 4. ORDERS & SPLIT PAYMENTS API
// ==========================================
app.get('/api/orders', async (req, res) => {
  try {
    const orders = await prisma.order.findMany({
      include: {
        customer: { include: { locality: true } },
        purchaseLot: { select: { id: true, lotCode: true } },
        payments: { orderBy: { paymentDate: 'asc' } },
      },
      orderBy: { id: 'desc' },
    });

    const enrichedOrders = orders.map((order) => {
      const totalAmount = order.qty * order.unitPrice;
      const totalPaid = order.payments.reduce((sum, p) => sum + p.amount, 0);
      const balanceDue = totalAmount - totalPaid;
      let paymentStatus = 'Unpaid';
      if (totalPaid >= totalAmount && totalAmount > 0) paymentStatus = 'Paid';
      else if (totalPaid > 0) paymentStatus = 'Partial';

      return {
        ...order,
        totalAmount,
        totalPaid,
        balanceDue,
        paymentStatus,
      };
    });

    res.json(enrichedOrders);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/orders', async (req, res) => {
  try {
    const { customerId, purchaseLotId, qty, unitPrice, orderDate, deliveryDate, deliveryRound, payments } = req.body;

    const validPayments = (payments || [])
      .filter((p) => Number(p.amount) > 0)
      .map((p) => ({
        paymentDate: p.paymentDate ? parseDate(p.paymentDate) : new Date(),
        mode: p.mode || 'Cash',
        amount: Number(p.amount),
      }));

    const order = await prisma.order.create({
      data: {
        customerId: Number(customerId),
        purchaseLotId: Number(purchaseLotId),
        qty: Number(qty),
        unitPrice: Number(unitPrice),
        orderDate: orderDate ? parseDate(orderDate) : new Date(),
        deliveryDate: deliveryDate ? parseDate(deliveryDate) : null,
        deliveryRound: deliveryRound ? Number(deliveryRound) : null,
        deliveryStatus: 'Pending',
        payments: {
          create: validPayments,
        },
      },
      include: {
        customer: { include: { locality: true } },
        payments: true,
      },
    });

    res.status(201).json(order);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/orders/:id/payments', async (req, res) => {
  try {
    const { paymentDate, mode, amount } = req.body;
    const payment = await prisma.orderPayment.create({
      data: {
        orderId: Number(req.params.id),
        paymentDate: paymentDate ? parseDate(paymentDate) : new Date(),
        mode: mode || 'Cash',
        amount: Number(amount),
      },
    });
    res.status(201).json(payment);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.patch('/api/orders/:id/deliver', async (req, res) => {
  try {
    const order = await prisma.order.update({
      where: { id: Number(req.params.id) },
      data: {
        deliveryStatus: req.body.deliveryStatus || 'Delivered',
        deliveryDate: req.body.deliveryDate ? parseDate(req.body.deliveryDate) : undefined,
      },
    });
    res.json(order);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Assign single or multiple orders to a Delivery Round (and optional delivery date)
app.patch('/api/orders/assign-round', async (req, res) => {
  try {
    const { orderIds, deliveryRound, deliveryDate } = req.body;
    const updateData = {
      deliveryRound: deliveryRound === null || deliveryRound === '' ? null : Number(deliveryRound),
    };
    if (deliveryDate) {
      updateData.deliveryDate = parseDate(deliveryDate);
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

// Update an existing Order (Lot, Qty, Unit Price, Dates, Round, Status)
app.put('/api/orders/:id', async (req, res) => {
  try {
    const { purchaseLotId, qty, unitPrice, orderDate, deliveryDate, deliveryRound, deliveryStatus } = req.body;
    const order = await prisma.order.update({
      where: { id: Number(req.params.id) },
      data: {
        purchaseLotId: Number(purchaseLotId),
        qty: Number(qty),
        unitPrice: Number(unitPrice),
        orderDate: orderDate ? parseDate(orderDate) : undefined,
        deliveryDate: deliveryDate ? parseDate(deliveryDate) : null,
        deliveryRound: deliveryRound === '' || deliveryRound === null ? null : Number(deliveryRound),
        deliveryStatus: deliveryStatus || 'Pending',
      },
    });
    res.json(order);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Delete an Order (and its payments via Cascade, restoring Lot stock)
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

// ==========================================
// 5. DASHBOARD SUMMARY KPIs API
// ==========================================
app.get('/api/dashboard-summary', async (req, res) => {
  try {
    const latestLot = await prisma.purchaseLot.findFirst({
      orderBy: { id: 'desc' },
      include: { orders: { select: { qty: true } } },
    });

    let latestLotStock = 0;
    let latestLotCode = 'N/A';
    if (latestLot) {
      const sold = latestLot.orders.reduce((sum, o) => sum + o.qty, 0);
      latestLotStock = latestLot.totalQty - sold;
      latestLotCode = latestLot.lotCode;
    }

    const allOrders = await prisma.order.findMany({
      include: { payments: true },
    });

    let pendingDeliveries = 0;
    let pendingDeliveryQty = 0;
    let pendingCollection = 0;
    let totalOrderQty = 0;

    allOrders.forEach((o) => {
      totalOrderQty += o.qty;
      if (o.deliveryStatus === 'Pending') {
        pendingDeliveries++;
        pendingDeliveryQty += o.qty;
      }
      const total = o.qty * o.unitPrice;
      const paid = o.payments.reduce((sum, p) => sum + p.amount, 0);
      if (total > paid) pendingCollection += total - paid;
    });

    res.json({
      latestLotCode,
      latestLotStock,
      totalOrders: allOrders.length,
      totalOrderQty,
      pendingDeliveries,
      pendingDeliveryQty,
      pendingCollection,
    });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Groundnut Oil OMS running at http://localhost:${PORT}`);
});