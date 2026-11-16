require('dotenv').config({ path: require('path').join(__dirname, '../server/.env') });
const mongoose = require('mongoose');

async function run() {
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI);
  console.log('Connected to MongoDB');

  const db = mongoose.connection.db;
  const projects = db.collection('projects');

  // Pick the first "approved" project and mark it completed
  const project = await projects.findOne({ status: 'approved' });
  if (!project) {
    console.log('No approved project found. Trying any project...');
    const any = await projects.findOne({});
    if (!any) return console.log('No projects at all!');
    const res = await projects.updateOne({ _id: any._id }, { $set: { status: 'completed', actualEndDate: new Date() } });
    console.log(`Marked "${any.title}" as completed. Modified: ${res.modifiedCount}`);
  } else {
    const res = await projects.updateOne({ _id: project._id }, { $set: { status: 'completed', actualEndDate: new Date() } });
    console.log(`Marked "${project.title}" as completed. Modified: ${res.modifiedCount}`);
  }

  await mongoose.disconnect();
}

run().catch(console.error);
