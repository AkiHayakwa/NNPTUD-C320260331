let express = require('express');
let router = express.Router();
let { CheckLogin } = require('../utils/authHandler');
let messageModel = require('../schemas/messages');
let { uploadImage } = require('../utils/uploadHandler');
let multer = require('multer');
let path = require('path');
let mongoose = require('mongoose');

// ═══════════════════════════════════════════════════════════════════
// GET /:userID
// Lấy toàn bộ tin nhắn giữa user hiện tại và userID (2 chiều)
// ═══════════════════════════════════════════════════════════════════
router.get('/:userID', CheckLogin, async function (req, res, next) {
    try {
        let currentUserId = req.user._id;
        let targetUserId = req.params.userID;

        // Validate targetUserId
        if (!mongoose.Types.ObjectId.isValid(targetUserId)) {
            return res.status(400).send({ message: 'userID không hợp lệ' });
        }

        // Lấy tất cả tin nhắn: currentUser -> targetUser  VÀ  targetUser -> currentUser
        let messages = await messageModel.find({
            $or: [
                { from: currentUserId, to: targetUserId },
                { from: targetUserId, to: currentUserId }
            ]
        })
            .populate('from', 'username avatarUrl')
            .populate('to', 'username avatarUrl')
            .sort({ createdAt: 1 }); // Sắp xếp theo thời gian tăng dần

        res.send(messages);
    } catch (error) {
        res.status(500).send({ message: error.message });
    }
});

// ═══════════════════════════════════════════════════════════════════
// POST /
// Gửi tin nhắn (text hoặc file) đến một userID
// Body (form-data):
//   - to: userID người nhận
//   - file: (optional) file đính kèm
//   - text: (optional, bắt buộc nếu không có file) nội dung text
// ═══════════════════════════════════════════════════════════════════
// Dùng multer any() để chấp nhận bất kỳ file nào (không giới hạn mimetype)
let storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, 'uploads/');
    },
    filename: function (req, file, cb) {
        let ext = path.extname(file.originalname);
        let newFileName = Date.now() + '-' + Math.round(Math.random() * 1e9) + ext;
        cb(null, newFileName);
    }
});
let uploadAny = multer({ storage: storage, limits: 20 * 1024 * 1024 });

router.post('/', CheckLogin, uploadAny.single('file'), async function (req, res, next) {
    try {
        let currentUserId = req.user._id;
        let { to } = req.body;

        // Validate người nhận
        if (!to || !mongoose.Types.ObjectId.isValid(to)) {
            return res.status(400).send({ message: 'Thiếu hoặc sai định dạng trường "to" (userID người nhận)' });
        }

        let messageContent;

        if (req.file) {
            // Có file đính kèm -> type = 'file', text = đường dẫn tới file
            messageContent = {
                type: 'file',
                text: req.file.path.replace(/\\/g, '/') // chuẩn hóa path
            };
        } else {
            // Không có file -> type = 'text', text = nội dung gửi
            let { text } = req.body;
            if (!text || !text.trim()) {
                return res.status(400).send({ message: 'Phải cung cấp nội dung text hoặc file' });
            }
            messageContent = {
                type: 'text',
                text: text.trim()
            };
        }

        let newMessage = new messageModel({
            from: currentUserId,
            to: to,
            messageContent: messageContent
        });

        newMessage = await newMessage.save();
        newMessage = await newMessage.populate('from', 'username avatarUrl');
        newMessage = await newMessage.populate('to', 'username avatarUrl');

        res.status(201).send(newMessage);
    } catch (error) {
        res.status(500).send({ message: error.message });
    }
});

// ═══════════════════════════════════════════════════════════════════
// GET /
// Lấy tin nhắn cuối cùng của mỗi cuộc hội thoại mà user hiện tại
// đã nhắn hoặc được nhắn (dạng inbox/danh sách chat)
// ═══════════════════════════════════════════════════════════════════
router.get('/', CheckLogin, async function (req, res, next) {
    try {
        let currentUserId = req.user._id;

        // Dùng aggregation để nhóm theo cặp hội thoại và lấy message cuối cùng
        let conversations = await messageModel.aggregate([
            {
                // Lọc tất cả message liên quan đến user hiện tại
                $match: {
                    $or: [
                        { from: new mongoose.Types.ObjectId(currentUserId) },
                        { to: new mongoose.Types.ObjectId(currentUserId) }
                    ]
                }
            },
            {
                // Tạo trường "partnerId" - ID của người kia trong cuộc hội thoại
                $addFields: {
                    partnerId: {
                        $cond: {
                            if: { $eq: ['$from', new mongoose.Types.ObjectId(currentUserId)] },
                            then: '$to',
                            else: '$from'
                        }
                    }
                }
            },
            {
                // Sắp xếp theo thời gian mới nhất trước
                $sort: { createdAt: -1 }
            },
            {
                // Nhóm theo partnerId, lấy message đầu tiên (tức là mới nhất)
                $group: {
                    _id: '$partnerId',
                    lastMessage: { $first: '$$ROOT' }
                }
            },
            {
                // Tái cấu trúc output
                $replaceRoot: { newRoot: '$lastMessage' }
            },
            {
                // Sắp xếp lại theo thời gian mới nhất
                $sort: { createdAt: -1 }
            },
            {
                // Lookup thông tin người gửi
                $lookup: {
                    from: 'users',
                    localField: 'from',
                    foreignField: '_id',
                    as: 'from',
                    pipeline: [
                        { $project: { username: 1, avatarUrl: 1 } }
                    ]
                }
            },
            { $unwind: '$from' },
            {
                // Lookup thông tin người nhận
                $lookup: {
                    from: 'users',
                    localField: 'to',
                    foreignField: '_id',
                    as: 'to',
                    pipeline: [
                        { $project: { username: 1, avatarUrl: 1 } }
                    ]
                }
            },
            { $unwind: '$to' }
        ]);

        res.send(conversations);
    } catch (error) {
        res.status(500).send({ message: error.message });
    }
});

module.exports = router;
