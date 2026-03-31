let express = require('express')
let router = express.Router()
let { uploadImage, uploadExcel } = require('../utils/uploadHandler')
let path = require('path')
let exceljs = require('exceljs')
let fs = require('fs')
let categoriesModel = require('../schemas/categories')
let productsModel = require('../schemas/products')
let inventoryModel = require('../schemas/inventories')
let mongoose = require('mongoose')
let slugify = require('slugify')

router.post('/one_image', uploadImage.single('file'), function (req, res, next) {
    if (!req.file) {
        res.status(404).send({
            message: "file not found"
        })
    } else {
        console.log(req.body);
        res.send({
            filename: req.file.filename,
            path: req.file.path,
            size: req.file.size
        })
    }
})
router.post('/multiple_images', uploadImage.array('files', 5), function (req, res, next) {
    if (!req.files) {
        res.status(404).send({
            message: "file not found"
        })
    } else {
        console.log(req.body);
        res.send(req.files.map(f => ({
            filename: f.filename,
            path: f.path,
            size: f.size
        })))
    }
})
router.get('/:filename', function (req, res, next) {
    let pathFile = path.join(
        __dirname, '../uploads', req.params.filename
    )
    res.sendFile(pathFile)
})

router.post('/excel', uploadExcel.single('file'), async function (req, res, next) {
    if (!req.file) {
        res.status(404).send({
            message: "file not found"
        })
    } else {
        //workbook->worksheet->column/row->cell
        let workbook = new exceljs.Workbook();
        let pathFile = path.join(
            __dirname, '../uploads', req.file.filename
        )
        await workbook.xlsx.readFile(pathFile)
        let worksheet = workbook.worksheets[0];
        let result = []
        let categories = await categoriesModel.find({
        });
        let categoriesMap = new Map();
        for (const category of categories) {
            categoriesMap.set(category.name, category._id)
        }
        let products = await productsModel.find({})
        let getTitle = products.map(p => p.title)
        let getSku = products.map(p => p.sku)

        for (let index = 2; index <= worksheet.rowCount; index++) {
            let errorsInRow = []
            const element = worksheet.getRow(index);
            let sku = element.getCell(1).value;
            let title = element.getCell(2).value;
            let category = element.getCell(3).value;

            let price = Number.parseInt(element.getCell(4).value)
            let stock = Number.parseInt(element.getCell(5).value)

            if (price < 0 || isNaN(price)) {
                errorsInRow.push("price khong hop le")
            }
            if (stock < 0 || isNaN(stock)) {
                errorsInRow.push("stock khong hop le")
            }
            if (!categoriesMap.has(category)) {
                errorsInRow.push('category khong hop le')
            }
            if (getSku.includes(sku)) {
                errorsInRow.push('sku bi trung')
            }
            if (getTitle.includes(title)) {
                errorsInRow.push('title khong hop le')
            }
            if (errorsInRow.length > 0) {
                result.push({
                    success: false,
                    data: errorsInRow
                });
                continue;
            }// 

            let session = await mongoose.startSession();
            session.startTransaction()
            try {
                let newProduct = new productsModel({
                    sku: sku,
                    title: title,
                    slug: slugify(title, {
                        replacement: '-',
                        remove: undefined,
                        lower: true,
                        strict: false,
                    }),
                    price: price,
                    description: title,
                    category: categoriesMap.get(category)
                });
                newProduct = await newProduct.save({ session });
                let newInventory = new inventoryModel({
                    product: newProduct._id,
                    stock: stock
                })
                newInventory = await newInventory.save({ session });
                newInventory = await newInventory.populate('product')
                await session.commitTransaction();
                await session.endSession()
                getTitle.push(title);
                getSku.push(sku)
                result.push({
                    success: true,
                    data: newInventory
                })
            } catch (error) {
                await session.abortTransaction();
                await session.endSession()
                result.push({
                    success: false,
                    data: error.message
                })
            }

        }
        fs.unlinkSync(pathFile)
        res.send(result.map(function (r, index) {
            if (r.success) {
                return { [index + 1]: r.data }
            } else {
                return { [index + 1]: r.data.join(',') }
            }
        }))
    }
})

// ═══════════════════════════════════════════════════════════
// Import Users from Excel file (columns: username, email)
// Password: random 16 chars, Role: "user"
// Send email with password to each user
// ═══════════════════════════════════════════════════════════
let userModel = require('../schemas/users')
let roleModel = require('../schemas/roles')
let crypto = require('crypto')
let { sendPasswordMail } = require('../utils/sendMail')

function generateRandomPassword(length) {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%';
    let password = '';
    for (let i = 0; i < length; i++) {
        password += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return password;
}

router.post('/import_users', uploadExcel.single('file'), async function (req, res, next) {
    if (!req.file) {
        return res.status(400).send({ message: "File not found" })
    }

    let workbook = new exceljs.Workbook();
    let pathFile = path.join(__dirname, '../uploads', req.file.filename)
    await workbook.xlsx.readFile(pathFile)
    let worksheet = workbook.worksheets[0];
    let result = []

    // Tìm role "user" trong DB
    let userRole = await roleModel.findOne({ name: 'user' })
    if (!userRole) {
        // Nếu chưa có role "user", tạo mới
        userRole = new roleModel({ name: 'user', description: 'Normal user' })
        await userRole.save()
    }

    // Lấy danh sách username và email đã tồn tại để check trùng
    let existingUsers = await userModel.find({ isDeleted: false })
    let existingUsernames = existingUsers.map(u => u.username)
    let existingEmails = existingUsers.map(u => u.email)

    for (let index = 2; index <= worksheet.rowCount; index++) {
        let errorsInRow = []
        const row = worksheet.getRow(index);
        let username = row.getCell(1).value;
        let email = row.getCell(2).value;

        // ExcelJS trả về object { text, hyperlink } cho ô có hyperlink (email)
        if (username && typeof username === 'object') {
            username = username.text || username.result || String(username);
        }
        if (email && typeof email === 'object') {
            email = email.text || email.result || String(email);
        }

        // Validate
        if (!username || String(username).trim() === '') {
            errorsInRow.push("username trống")
        }
        if (!email || String(email).trim() === '') {
            errorsInRow.push("email trống")
        }

        username = String(username).trim()
        email = String(email).trim().toLowerCase()

        if (existingUsernames.includes(username)) {
            errorsInRow.push("username đã tồn tại")
        }
        if (existingEmails.includes(email)) {
            errorsInRow.push("email đã tồn tại")
        }

        if (errorsInRow.length > 0) {
            result.push({
                row: index,
                success: false,
                data: errorsInRow.join(', ')
            })
            continue;
        }

        // Tạo password ngẫu nhiên 16 ký tự
        let rawPassword = generateRandomPassword(16)

        try {
            let newUser = new userModel({
                username: username,
                password: rawPassword, // sẽ được hash bởi pre('save') hook
                email: email,
                role: userRole._id,
                status: true
            })
            await newUser.save()

            // Thêm vào danh sách đã tồn tại để check trùng cho các dòng tiếp theo
            existingUsernames.push(username)
            existingEmails.push(email)

            // Gửi email password cho user (delay 1s để tránh rate limit Mailtrap)
            let mailSent = true;
            try {
                await new Promise(resolve => setTimeout(resolve, 1000));
                await sendPasswordMail(email, username, rawPassword)
            } catch (mailErr) {
                mailSent = false;
                console.log(`[IMPORT] Email gửi thất bại cho ${email}: ${mailErr.message}`)
            }

            result.push({
                row: index,
                success: true,
                data: {
                    username: username,
                    email: email,
                    message: mailSent ? "Tạo tài khoản thành công, email đã gửi" : "Tạo tài khoản thành công, nhưng gửi email thất bại"
                }
            })
        } catch (error) {
            result.push({
                row: index,
                success: false,
                data: error.message
            })
        }
    }

    fs.unlinkSync(pathFile)
    res.send({
        total: result.length,
        success: result.filter(r => r.success).length,
        failed: result.filter(r => !r.success).length,
        details: result
    })
})

module.exports = router;