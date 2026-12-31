<?php

use App\Http\Controllers\Admin\SsoController;
use App\Http\Controllers\Admin\ImAdminController;
use Illuminate\Support\Facades\Route;

Route::get('/', fn() => redirect('/im-admin'));

// APP 免密进后台：票据兑换成会话后再跳控制台
Route::get('/admin/sso', [SsoController::class, 'consume'])->name('admin.sso');

// ZXChat IM 管理后台（独立入口 /im-admin，独立登录态，不复用社区后台 /admin）
Route::get('/im-admin/login', [ImAdminController::class, 'showLogin']);
Route::post('/im-admin/login', [ImAdminController::class, 'login']);
Route::post('/im-admin/logout', [ImAdminController::class, 'logout']);
Route::prefix('im-admin')->middleware('im.admin')->name('im-admin.')->group(function () {
    Route::get('/', [ImAdminController::class, 'overview'])->name('overview');
    Route::get('/config', [ImAdminController::class, 'config'])->name('config');
    Route::post('/config', [ImAdminController::class, 'configSave'])->name('config.save');
    Route::get('/groups', [ImAdminController::class, 'groups'])->name('groups');
    Route::get('/groups/{id}', [ImAdminController::class, 'groupShow'])->whereNumber('id')->name('groups.show');
    Route::post('/groups/{id}/action', [ImAdminController::class, 'groupAction'])->whereNumber('id')->name('groups.action');
    Route::get('/transfers', [ImAdminController::class, 'transfers'])->name('transfers');
    Route::get('/redpackets', [ImAdminController::class, 'redpackets'])->name('redpackets');
    Route::get('/gifts', [ImAdminController::class, 'gifts'])->name('gifts');
    Route::get('/calls', [ImAdminController::class, 'calls'])->name('calls');
    Route::get('/moments', [ImAdminController::class, 'moments'])->name('moments');
    Route::post('/moments/{id}/delete', [ImAdminController::class, 'momentDelete'])->whereNumber('id')->name('moments.delete');
    Route::post('/moments/{id}/restore', [ImAdminController::class, 'momentRestore'])->whereNumber('id')->name('moments.restore');
    Route::get('/files', [ImAdminController::class, 'files'])->name('files');
    Route::post('/files/cleanup', [ImAdminController::class, 'filesCleanup'])->name('files.cleanup');
});
