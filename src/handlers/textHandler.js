async function handleTextMessage({ message, sender, sendInteractiveButtons }) {
  const incomingText = message.text?.body;

  if (typeof incomingText !== "string") return;

  console.log("Customer:", sender);
  console.log("Message:", incomingText);

  await sendInteractiveButtons(
    sender,
    "Hello! 👋 Welcome to The Sweet Oven Bakery! 🍰\n\nWhat would you like to do today?",
    [
      { id: "EXPLORE", title: "Explore Products" },
      { id: "ORDER", title: "Place an Order" },
      { id: "SUPPORT", title: "Talk to Us" },
    ],
  );
}

module.exports = {
  handleTextMessage,
};
