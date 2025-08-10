import { MongoClient, MongoClientOptions } from "mongodb";
import dotenv from "dotenv";

dotenv.config();

const uri = process.env.MONGODB_URI || "none";
const options: MongoClientOptions = {};

let client: MongoClient | null = null;
let clientPromise: Promise<MongoClient> | null = null;

async function connectToDatabase(): Promise<MongoClient> {
  if (clientPromise) return clientPromise;

  client = new MongoClient(uri, options);
  clientPromise = client
    .connect()
    .then((c) => {
      if (process.env.NODE_ENV === "development") {
        console.log("✅ MongoDB connected");
      }
      return c;
    })
    .catch((err) => {
      console.error("❌ MongoDB connection failed:", err);
      clientPromise = null;
      throw err;
    });

  return clientPromise;
}


export default connectToDatabase;
