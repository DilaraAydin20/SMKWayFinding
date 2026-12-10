import { DataTypes } from 'sequelize'
import sequelize from '../config/db.js'

const Feedback = sequelize.define('Feedback', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  age: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  gender: {
    type: DataTypes.STRING(25),
    allowNull: true
  },
  feedback_comment: {
    type: DataTypes.TEXT,
    allowNull: false
  },
  user_id: {
    type: DataTypes.INTEGER,
    references: { model: 'users', key: 'id' },
    allowNull: true
  }
}, {
  tableName: 'feedbacks',
  timestamps: false
})

export default Feedback