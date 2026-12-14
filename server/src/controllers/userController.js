import { sendSuccess, sendError } from '../utils/responseHandler.js';
import {
  listUsersWithCounts,
  findUserById,
  findUserByEmail,
  changeUserRole,
  changeUserStatus,
  removeUserById,
} from '../services/userService.js';

export const getAllUsers = async (req, res, next) => {
  try {
    const users = await listUsersWithCounts(req.query);
    return sendSuccess(res, users, 'Users retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const getUserById = async (req, res, next) => {
  try {
    const user = await findUserById(req.params.id);
    if (!user) return sendError(res, 'User not found', 404);
    return sendSuccess(res, user, 'User found');
  } catch (error) {
    next(error);
  }
};

export const getUserByEmail = async (req, res, next) => {
  try {
    const user = await findUserByEmail(req.params.email);
    if (!user) return sendError(res, 'User not found', 404);
    return sendSuccess(res, user, 'User found');
  } catch (error) {
    next(error);
  }
};

export const updateUserRole = async (req, res, next) => {
  try {
    const { role } = req.body;
    if (!role) return sendError(res, 'Role is required', 400);
    const updated = await changeUserRole(req.params.id, role, req.user);
    if (!updated) return sendError(res, 'User not found', 404);
    return sendSuccess(res, updated, `User role updated to ${role}`);
  } catch (error) {
    next(error);
  }
};

export const updateUserStatus = async (req, res, next) => {
  try {
    const { status } = req.body;
    if (!status) return sendError(res, 'Status is required', 400);
    const updated = await changeUserStatus(req.params.id, status, req.user);
    if (!updated) return sendError(res, 'User not found', 404);
    return sendSuccess(res, updated, `User status updated to ${status}`);
  } catch (error) {
    next(error);
  }
};

export const deleteUser = async (req, res, next) => {
  try {
    const deleted = await removeUserById(req.params.id, req.user);
    if (!deleted) return sendError(res, 'User not found', 404);
    return sendSuccess(res, null, 'User deleted successfully');
  } catch (error) {
    next(error);
  }
};

export default {
  getAllUsers,
  getUserById,
  getUserByEmail,
  updateUserRole,
  updateUserStatus,
  deleteUser,
};
