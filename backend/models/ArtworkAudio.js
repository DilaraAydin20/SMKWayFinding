import { DataTypes } from 'sequelize'
import sequelize from '../config/db.js'

const ArtworkAudio = sequelize.define('ArtworkAudio', {
  cache_key: {
    type: DataTypes.STRING(64),
    primaryKey: true,
    allowNull: false
  },
  language: {
    type: DataTypes.STRING(10),
    allowNull: false
  },
  audio_data: {
    type: DataTypes.BLOB('medium'),
    allowNull: false
  },
  created_at: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW,
    allowNull: false
  }
}, {
  tableName: 'artwork_audio',
  timestamps: false
})

export default ArtworkAudio