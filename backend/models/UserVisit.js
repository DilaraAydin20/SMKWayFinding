import { DataTypes } from 'sequelize'
import sequelize from '../config/db.js'

const UserVisit = sequelize.define('UserVisit', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  user_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    field: 'user_id',
    references: { model: 'users', key: 'id' }
  },
  room_osm_id: {
    type: DataTypes.STRING(100),
    allowNull: true,
    field: 'room_osm_id'
  },
  room_name: {
    type: DataTypes.STRING(200),
    allowNull: true
  },
  artwork_smk_id: {
    type: DataTypes.STRING(255),
    allowNull: true,
    field: 'artwork_smk_id',
    references: { model: 'artworks', key: 'smk_id' }
  },
  scanned_at: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW,
    field: 'scanned_at'
  }
}, {
  tableName: 'user_visits',
  timestamps: false
})

export default UserVisit
