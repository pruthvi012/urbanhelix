require('dotenv').config({ path: require('path').join(__dirname, '../server/.env') });
const mongoose = require('mongoose');

async function run() {
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI);
  const db = mongoose.connection.db;
  const collections = await db.listCollections().toArray();
  console.log('Collections:', collections.map(c => c.name));

  // Search all collections for anything with Koramangala / ward 186
  for (const col of collections) {
    if (col.name.startsWith('system.')) continue;
    const docs = await db.collection(col.name).find({ 
      $or: [
        { 'location.wardNo': 186 },
        { 'location.ward': /koramangala/i },
        { 'ward': /186/i }
      ]
    }, { projection: { title: 1, status: 1, 'location.ward': 1, 'location.wardNo': 1, ward: 1 } }).limit(5).toArray();
    if (docs.length > 0) console.log(`\n[${col.name}]:`, JSON.stringify(docs, null, 2));
  }
  await mongoose.disconnect();
}
run().catch(console.error);
