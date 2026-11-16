require('dotenv').config({ path: require('path').join(__dirname, '../server/.env') });
const mongoose = require('mongoose');

async function run() {
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI);
  console.log('Connected to:', mongoose.connection.host);
  const db = mongoose.connection.db;

  // Find ALL projects regardless of filter - show titles and wards
  const all = await db.collection('projects').find({}).toArray();
  console.log('Total projects in THIS DB:', all.length);
  all.forEach(p => {
    console.log(`  [${p.status}] "${p.title}" - Ward ${p.location?.wardNo || p.location?.ward} - ${p.location?.area}`);
  });

  await mongoose.disconnect();
}
run().catch(console.error);
