<?php

namespace App\Http\Controllers\Admin;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * ZXChat IM 管理后台（独立入口 /im-admin）
 * - 独立登录页 + 独立 session key（im_admin_id），不复用旧社区控制台的登录页/侧栏/首页
 * - 面板逻辑继承 ImController（配置中心 / 群聊 / 转账 / 红包 / 礼物 / 朋友圈 / 文件 / 通话 / 概览）
 * - 模板 resources/views/admin/im/*，视觉基于开源 Tabler（MIT，public/vendor/tabler）
 */
class ImAdminController extends ImController
{
    public function showLogin(Request $request)
    {
        if ($request->session()->get('im_admin_id')) {
            return redirect('/im-admin');
        }
        return view('admin.im.login');
    }

    public function login(Request $request)
    {
        $username = trim((string)$request->input('username'));
        $password = (string)$request->input('password');
        $row = DB::table('admin_users')->where('username', $username)->first();
        $ok = $row && (int)$row->status === 1 && password_verify($password, (string)$row->password);
        if (!$ok) {
            return back()->withErrors(['username' => '账号或密码不正确'])->withInput($request->only('username'));
        }
        $request->session()->regenerate();
        $request->session()->put('im_admin_id', (int)$row->id);
        DB::table('admin_users')->where('id', $row->id)->update(['last_login' => now()]);
        return redirect('/im-admin');
    }

    public function logout(Request $request)
    {
        $request->session()->forget('im_admin_id');
        $request->session()->regenerate();
        return redirect('/im-admin/login');
    }

    /** 覆盖 AdminOps::logAction：写入 im_admin_id 对应的操作人 */
    protected function logAction(Request $request, string $action, string $detail = ''): void
    {
        $adminId = (int)$request->session()->get('im_admin_id', 0);
        $name = '管理员';
        if ($adminId) {
            $row = DB::table('admin_users')->where('id', $adminId)->first();
            $name = $row->nickname ?? ($row->username ?? '管理员');
        }
        DB::table('admin_logs')->insert([
            'admin_id' => $adminId,
            'admin_name' => $name,
            'action' => mb_substr($action, 0, 80),
            'detail' => mb_substr($detail, 0, 500),
            'ip' => (string)$request->ip(),
            'created_at' => now(),
        ]);
    }
}
