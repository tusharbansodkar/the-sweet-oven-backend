require("dotenv").config();

const connectDB = require("../config/db");
const Business = require("../models/Business");
const Product = require("../models/Product");

const BUSINESS_SLUG = "the-sweet-oven";

const products = [
  {
    retailerId: "CHOCO_TRUFFLE_500G",
    name: "Chocolate Truffle Cake",
    description: "Rich chocolate truffle cake, 500g",
    category: "cakes",
    pricePaise: 65000,
    unit: "500g",
    sortOrder: 1,
  },
  {
    retailerId: "BLACK_FOREST_500G",
    name: "Black Forest Cake",
    description: "Classic black forest cake, 500g",
    category: "cakes",
    pricePaise: 45000,
    unit: "500g",
    sortOrder: 2,
  },
  {
    retailerId: "RED_VELVET_500G",
    name: "Red Velvet Cake",
    description: "Soft red velvet cake, 500g",
    category: "cakes",
    pricePaise: 65000,
    unit: "500g",
    sortOrder: 3,
  },
  {
    retailerId: "PINEAPPLE_500G",
    name: "Pineapple Cake",
    description: "Fresh pineapple cake, 500g",
    category: "cakes",
    pricePaise: 40000,
    unit: "500g",
    sortOrder: 4,
  },
  {
    retailerId: "CHOCOLATE_PASTRY",
    name: "Chocolate Pastry",
    description: "Delicious chocolate pastry",
    category: "pastries",
    pricePaise: 6000,
    unit: "piece",
    sortOrder: 5,
  },
  {
    retailerId: "PINEAPPLE_PASTRY",
    name: "Pineapple Pastry",
    description: "Fresh pineapple pastry",
    category: "pastries",
    pricePaise: 5000,
    unit: "piece",
    sortOrder: 6,
  },
  {
    retailerId: "CHOC_FUDGE_BROWNIE",
    name: "Chocolate Fudge Brownie",
    description: "Rich and fudgy chocolate brownie",
    category: "brownies-cookies",
    pricePaise: 7000,
    unit: "piece",
    sortOrder: 7,
  },
  {
    retailerId: "CHOCO_CHIP_COOKIES_200G",
    name: "Choco Chip Cookies",
    description: "Crunchy chocolate chip cookies, 200g",
    category: "brownies-cookies",
    pricePaise: 12000,
    unit: "200g",
    sortOrder: 8,
  },
  {
    retailerId: "CHOC_CUPCAKE",
    name: "Chocolate Cupcake",
    description: "Soft chocolate cupcake",
    category: "special-treats",
    pricePaise: 5000,
    unit: "piece",
    sortOrder: 9,
  },
  {
    retailerId: "CHEESE_GARLIC_BREAD",
    name: "Cheese Garlic Bread",
    description: "Cheesy garlic bread",
    category: "special-treats",
    pricePaise: 10000,
    unit: "piece",
    sortOrder: 10,
  },
];

const seedProducts = async () => {
  try {
    await connectDB();

    const business = await Business.findOne({
      slug: BUSINESS_SLUG,
    });

    if (!business) {
      throw new Error("The Sweet Oven business was not found.");
    }

    const operations = products.map((product) => ({
      updateOne: {
        filter: {
          businessId: business._id,
          retailerId: product.retailerId,
        },
        update: {
          $set: product,
          $setOnInsert: {
            businessId: business._id,
          },
        },
        upsert: true,
      },
    }));

    const result = await Product.bulkWrite(operations, { timestamps: false });

    console.log("Product seeding completed!");
    console.log("Inserted:", result.upsertedCount);
    console.log("Updated:", result.modifiedCount);

    const savedProducts = await Product.find({
      businessId: business._id,
    }).sort({ sortOrder: 1 });

    console.log("Total products:", savedProducts.length);

    process.exit(0);
  } catch (error) {
    console.error("Product seeding failed:", error.message);
    process.exit(1);
  }
};

seedProducts();
