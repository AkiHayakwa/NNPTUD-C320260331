const nodemailer = require("nodemailer");

const transporter = nodemailer.createTransport({
    host: "sandbox.smtp.mailtrap.io",
    port: 2525,
    secure: false,
    auth: {
        user: "88d47c3ddf69f8",
        pass: "8a6da019d67a19",
    },
});

module.exports = {
    sendMail: async function (to, url) {
        await transporter.sendMail({
            from: 'admin@haha.com',
            to: to,
            subject: "reset password email",
            text: "click vao day de doi pass", // Plain-text version of the message
            html: "click vao <a href=" + url + ">day</a> de doi pass", // HTML version of the message
        })
    },
    sendPasswordMail: async function (to, username, password) {
        await transporter.sendMail({
            from: 'admin@nnptud.com',
            to: to,
            subject: "NNPTUD - Tài khoản của bạn đã được tạo",
            html: `
                <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:520px;margin:0 auto;padding:32px;background:#f8faff;border-radius:16px;">
                    <div style="text-align:center;margin-bottom:24px;">
                        <h1 style="color:#0A2463;font-size:24px;margin:0;">NNPTUD</h1>
                        <p style="color:#64748B;font-size:14px;margin:4px 0 0;">Thông tin tài khoản</p>
                    </div>
                    <div style="background:white;border-radius:12px;padding:32px;box-shadow:0 2px 8px rgba(0,0,0,0.06);">
                        <p style="color:#1E293B;font-size:15px;margin:0 0 8px;">Xin chào <strong>${username}</strong>,</p>
                        <p style="color:#475569;font-size:14px;margin:0 0 20px;">Tài khoản của bạn đã được tạo. Dưới đây là thông tin đăng nhập:</p>
                        <div style="background:#F0F4FF;border-radius:12px;padding:20px;margin-bottom:20px;">
                            <table style="width:100%;border-collapse:collapse;">
                                <tr>
                                    <td style="color:#64748B;font-size:13px;padding:6px 0;font-weight:600;">Username:</td>
                                    <td style="color:#0A2463;font-size:14px;padding:6px 0;font-weight:700;">${username}</td>
                                </tr>
                                <tr>
                                    <td style="color:#64748B;font-size:13px;padding:6px 0;font-weight:600;">Email:</td>
                                    <td style="color:#0A2463;font-size:14px;padding:6px 0;font-weight:700;">${to}</td>
                                </tr>
                                <tr>
                                    <td style="color:#64748B;font-size:13px;padding:6px 0;font-weight:600;">Mật khẩu:</td>
                                    <td style="color:#0A2463;font-size:14px;padding:6px 0;font-weight:700;font-family:monospace;letter-spacing:1px;">${password}</td>
                                </tr>
                            </table>
                        </div>
                        <p style="color:#EF4444;font-size:13px;margin:0;font-weight:600;">⚠️ Vui lòng đổi mật khẩu sau khi đăng nhập lần đầu.</p>
                    </div>
                </div>
            `
        })
    }
}

// Send an email using async/await
