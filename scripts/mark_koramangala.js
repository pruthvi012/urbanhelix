require('dotenv').config({ path: require('path').join(__dirname, '../server/.env') });
const mongoose = require('mongoose');

async function run() {
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI);
  console.log('Connected');
  const db = mongoose.connection.db;

  const res = await db.collection('projects').updateOne(
    { 'location.wardNo': 186 },
    { $set: { status: 'completed', actualEndDate: new Date() } }
  );

  if (res.modifiedCount === 0) {
    // fallback: try matching ward string
    const res2 = await db.collection('projects').updateOne(
      { 'location.ward': /186/i },
      { $set: { status: 'completed', actualEndDate: new Date() } }
    );
    console.log('Modified (string match):', res2.modifiedCount);
  } else {
    console.log('Modified (wardNo):', res.modifiedCount);
  }

  await mongoose.disconnect();
}
run().catch(console.error);
