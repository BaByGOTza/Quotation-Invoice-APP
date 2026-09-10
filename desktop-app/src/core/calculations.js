function roundMoney(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function calculateTotals(lines, discountType, discountValue) {
  const totals = (lines || []).reduce((result, line) => {
    const lineTotal = (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0);
    if (line.category === 'labor') result.laborTotal += lineTotal;
    else result.goodsTotal += lineTotal;
    return result;
  }, { goodsTotal: 0, laborTotal: 0 });

  const goodsTotal = roundMoney(totals.goodsTotal);
  const laborTotal = roundMoney(totals.laborTotal);
  const subtotal = roundMoney(goodsTotal + laborTotal);
  const requestedDiscount = discountType === 'percent'
    ? subtotal * ((Number(discountValue) || 0) / 100)
    : Number(discountValue) || 0;
  const discount = roundMoney(Math.min(Math.max(requestedDiscount, 0), subtotal));
  const laborDiscount = roundMoney(Math.min(discount, laborTotal));
  const goodsDiscount = roundMoney(discount - laborDiscount);
  const withholdingBase = roundMoney(Math.max(laborTotal - laborDiscount, 0));
  const withholdingTax = roundMoney(withholdingBase * 0.03);
  const total = roundMoney(subtotal - discount);

  return {
    subtotal,
    goodsTotal,
    laborTotal,
    discount,
    goodsDiscount,
    laborDiscount,
    withholdingBase,
    vat: 0,
    withholdingTax,
    total,
    payable: roundMoney(Math.max(total - withholdingTax, 0))
  };
}

module.exports = { calculateTotals, roundMoney };
