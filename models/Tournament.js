const mongoose = require('mongoose');

const tournamentSchema = new mongoose.Schema({
  name: String,
  startDate: Date,
  status: { type: String, default: 'Active' }
});

module.exports = mongoose.model('Tournament', tournamentSchema);