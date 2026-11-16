require('dotenv').config({ path: require('path').join(__dirname, '../server/.env') });
const mongoose = require('mongoose');

async function run() {
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI);
  const db = mongoose.connection.db;

  const docs = await db.collection('wards').find({}, {
    projection: { _id: 1, name: 1, wardNo: 1, area: 1, projects: 1 }
  }).limit(10).toArray();

  console.log(JSON.stringify(docs.slice(0,3), null, 2));

  // Also check ALL projects regardless of filter
  const allProjects = await db.collection('projects').find({}, {
    projection: { _id: 1, title: 1, status: 1, 'location.ward': 1, 'location.wardNo': 1, 'location.area': 1 }
  }).toArray();
  console.log('\nALL PROJECTS COUNT:', allProjects.length);
  console.log(JSON.stringify(allProjects, null, 2));

  await mongoose.disconnect();
}
run().catch(console.error);
