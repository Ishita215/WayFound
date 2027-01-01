// Gives an existing account the administrator role: npm run create-admin -- someone@example.com
import mongoose from 'mongoose';
import { config } from '../config.ts';
import { User } from '../models/index.ts';

const email = process.argv[2]?.toLowerCase();
if (!email) { console.error('Usage: npm run create-admin -- <email of an existing account>'); process.exit(1); }
await mongoose.connect(config.MONGO_URI);
const user = await User.findOneAndUpdate({ email }, { role: 'admin', emailVerified: true });
console.log(user ? `${email} is now an administrator.` : `No account uses ${email}. Register on the website first.`);
await mongoose.disconnect();
process.exit(user ? 0 : 1);
