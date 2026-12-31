<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

/**
 * ZXChat IM 管理后台独立登录态（session key: im_admin_id）
 * 与旧社区后台（admin_id）完全隔离：退出/登录互不影响，也不复用旧后台布局。
 */
class ImAdminAuth
{
    public function handle(Request $request, Closure $next): Response
    {
        $id = (int)$request->session()->get('im_admin_id', 0);
        if ($id <= 0) {
            return redirect('/im-admin/login');
        }
        $admin = DB::table('admin_users')->where('id', $id)->where('status', 1)->first();
        if (!$admin) {
            $request->session()->forget('im_admin_id');
            return redirect('/im-admin/login');
        }
        view()->share('adminUser', $admin);
        return $next($request);
    }
}
