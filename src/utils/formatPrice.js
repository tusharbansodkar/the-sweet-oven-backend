const formatPrice = (amountInPaise) => {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
  }).format(amountInPaise / 100);
};

module.exports = { formatPrice };
