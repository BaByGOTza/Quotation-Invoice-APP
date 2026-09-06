function toMoney(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function calculateDocumentTotals(lines, discountType = 'fixed', discountValue = 0, withholdingRate = 3) {
  const totalsByCategory = (lines || []).reduce((totals, line) => {
    const quantity = Number(line.quantity) || 0;
    const unitPrice = Number(line.unitPrice) || 0;
    const lineTotal = quantity * unitPrice;
    if (line.category === 'labor') totals.laborTotal += lineTotal;
    else totals.goodsTotal += lineTotal;
    return totals;
  }, { goodsTotal: 0, laborTotal: 0 });
  const goodsTotal = toMoney(totalsByCategory.goodsTotal);
  const laborTotal = toMoney(totalsByCategory.laborTotal);
  const subtotal = toMoney(goodsTotal + laborTotal);

  const requestedDiscount = discountType === 'percent'
    ? subtotal * ((Number(discountValue) || 0) / 100)
    : Number(discountValue) || 0;
  const discount = toMoney(Math.min(Math.max(requestedDiscount, 0), subtotal));
  const vat = 0;
  const total = toMoney(subtotal - discount + vat);
  const laborDiscount = subtotal === 0 ? 0 : discount * (laborTotal / subtotal);
  const withholdingBase = Math.max(laborTotal - laborDiscount, 0);
  const withholdingTax = toMoney(withholdingBase * ((Number(withholdingRate) || 0) / 100));
  const payable = toMoney(Math.max(total - withholdingTax, 0));

  return { subtotal, goodsTotal, laborTotal, discount, vat, withholdingTax, total, payable };
}

if (typeof module !== 'undefined') {
  module.exports = { calculateDocumentTotals };
}
