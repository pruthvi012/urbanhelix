require('dotenv').config({ path: require('path').join(__dirname, '../server/.env') });
const mongoose = require('mongoose');

async function run() {
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI);
  const db = mongoose.connection.db;

  const docs = await db.collection('grievances').find({}, {
    projection: { title: 1, status: 1, ward: 1, wardNo: 1, area: 1, category: 1, 'location.ward': 1, 'location.wardNo': 1 }
  }).limit(20).toArray();

  console.log(JSON.stringify(docs, null, 2));
  await mongoose.disconnect();
}
run().catch(console.error);
