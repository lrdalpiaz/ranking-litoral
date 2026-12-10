const mongoose = require('mongoose');

const matchSchema = new mongoose.Schema({
  tournamentId: mongoose.Schema.Types.ObjectId,
  className: String, // 'A', 'B', etc.
  groupNumber: Number, // 1, 2, 3...
  player1Id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  player2Id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

  set1: { p1: Number, p2: Number },
  set2: { p1: Number, p2: Number },
  set3: { p1: Number, p2: Number }, // Tiebreak
  round: Number,       // Semana 1, 2, 3...
  deadline: Date,      // Data final daquela semana
  played: { type: Boolean, default: false },
  // Tipo do resultado quando played=true (ver public/javascripts/scoreRules.js):
  // 'normal' = placar jogado | 'wo' = WO simples (6-0 6-0 para quem compareceu) | 'not_played' = 0x0 / WO duplo
  // null em partidas antigas: o tipo é deduzido do placar.
  result: { type: String, enum: ['normal', 'wo', 'not_played', null], default: null },
  
  isPlayoff: { type: Boolean, default: false },
  playoffStage: { type: String, enum: ['quartas', 'semifinal', 'final'], default: null },
  
  // Identificadores da árvore (Ex: 'Q1', 'Q2', 'S1', 'F1')
  playoffKey: { type: String, default: null },
  nextPlayoffKey: { type: String, default: null }, // Para onde vai o vencedor
  nextPlayoffSlot: { type: String, enum: ['player1', 'player2'], default: null }, // Entra como player1 ou player2?

  player1Source: { class: String, groupNumber: Number, position: Number },
  player2Source: { class: String, groupNumber: Number, position: Number }
}, { collection: 'matches' });

// Consultas mais comuns: agenda/ranking por torneio+classe+grupo, chave de playoff e partidas de um jogador
matchSchema.index({ tournamentId: 1, className: 1, groupNumber: 1, round: 1 });
matchSchema.index({ tournamentId: 1, className: 1, playoffKey: 1 });
matchSchema.index({ player1Id: 1 });
matchSchema.index({ player2Id: 1 });

module.exports = mongoose.model('Match', matchSchema);