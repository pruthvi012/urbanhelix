require('dotenv').config({ path: require('path').join(__dirname, '../server/.env') });
const mongoose = require('mongoose');

async function run() {
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI);
  const db = mongoose.connection.db;

  const projects = await db.collection('projects').find({}, {
    projection: { title: 1, status: 1, 'location.ward': 1, 'location.wardNo': 1, 'location.area': 1 }
  }).toArray();

  console.log(JSON.stringify(projects, null, 2));
  await mongoose.disconnect();
}
run().catch(console.error);
