require('dotenv').config({ path: require('path').join(__dirname, '../server/.env') });
const mongoose = require('mongoose');

async function run() {
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI);
  const db = mongoose.connection.db;

  // Find all projects with title containing "pothole" or ward 186
  const docs = await db.collection('projects').find({
    $or: [
      { title: /pothole/i },
      { 'location.wardNo': 186 },
      { 'location.ward': /koramangala/i }
    ]
  }, {
    projection: { _id: 1, title: 1, status: 1, 'location.ward': 1, 'location.wardNo': 1, 'location.area': 1 }
  }).toArray();

  console.log(JSON.stringify(docs, null, 2));
  await mongoose.disconnect();
}
run().catch(console.error);
