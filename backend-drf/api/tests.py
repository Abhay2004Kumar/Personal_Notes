from pathlib import Path
import tempfile

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from rest_framework import status
from rest_framework.test import APITestCase

from .models import Block, Page, User
from .storage import extract_cloudinary_public_id


class AuthEndpointsTests(APITestCase):
    def test_register_success_and_derives_name(self):
        response = self.client.post(
            '/api/auth/register',
            {'email': 'Alice@Example.com', 'password': 'Password123!'},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        data = response.json()
        self.assertIn('token', data)
        self.assertEqual(data['user']['email'], 'alice@example.com')
        self.assertEqual(data['user']['name'], 'alice')
        self.assertIn('_id', data['user'])
        self.assertIn('createdAt', data['user'])
        self.assertTrue(User.objects.filter(email='alice@example.com').exists())

    def test_register_duplicate_email_returns_409(self):
        User.objects.create_user(email='dup@example.com', password='Password123!', name='Dup')
        response = self.client.post(
            '/api/auth/register',
            {'email': 'dup@example.com', 'password': 'Password123!'},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.json()['error']['code'], 'EMAIL_ALREADY_EXISTS')

    def test_register_validation_error_returns_400(self):
        response = self.client.post(
            '/api/auth/register',
            {'email': 'not-an-email', 'password': '123'},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.json()['error']['code'], 'VALIDATION_ERROR')

    def test_login_success_and_me_endpoint(self):
        self.client.post(
            '/api/auth/register',
            {'email': 'bob@example.com', 'password': 'Password123!', 'name': 'Bob'},
            format='json',
        )

        login_res = self.client.post(
            '/api/auth/login',
            {'email': 'BOB@example.com', 'password': 'Password123!'},
            format='json',
        )
        self.assertEqual(login_res.status_code, status.HTTP_200_OK)
        token = login_res.json()['token']

        me_res = self.client.get(
            '/api/auth/me',
            HTTP_AUTHORIZATION=f'Bearer {token}',
        )
        self.assertEqual(me_res.status_code, status.HTTP_200_OK)
        self.assertEqual(me_res.json()['user']['email'], 'bob@example.com')
        self.assertEqual(me_res.json()['user']['name'], 'Bob')

    def test_login_invalid_credentials_returns_401(self):
        User.objects.create_user(email='carol@example.com', password='Password123!', name='Carol')
        response = self.client.post(
            '/api/auth/login',
            {'email': 'carol@example.com', 'password': 'WrongPassword'},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(response.json()['error']['code'], 'INVALID_CREDENTIALS')

    def test_me_requires_valid_bearer_token(self):
        missing_res = self.client.get('/api/auth/me')
        self.assertEqual(missing_res.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(missing_res.json()['error']['code'], 'UNAUTHORIZED')

        bad_res = self.client.get(
            '/api/auth/me',
            HTTP_AUTHORIZATION='Bearer not.a.valid.jwt',
        )
        self.assertEqual(bad_res.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(bad_res.json()['error']['code'], 'INVALID_TOKEN')


class PageEndpointsTests(APITestCase):
    def setUp(self):
        res_a = self.client.post(
            '/api/auth/register',
            {'email': 'usera@example.com', 'password': 'Password123!', 'name': 'User A'},
            format='json',
        )
        self.token_a = res_a.json()['token']
        self.user_a_id = res_a.json()['user']['_id']

        res_b = self.client.post(
            '/api/auth/register',
            {'email': 'userb@example.com', 'password': 'Password123!', 'name': 'User B'},
            format='json',
        )
        self.token_b = res_b.json()['token']

    def test_register_seeds_welcome_page(self):
        res = self.client.get('/api/pages', HTTP_AUTHORIZATION=f'Bearer {self.token_a}')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        pages = res.json()['pages']
        self.assertEqual(len(pages), 1)
        self.assertEqual(pages[0]['title'], 'Welcome, User A')
        self.assertEqual(pages[0]['icon'], '👋')

    def test_create_list_search_and_tenant_isolation(self):
        create_res = self.client.post(
            '/api/pages',
            {'title': 'Project Roadmap', 'icon': None},
            format='json',
            HTTP_AUTHORIZATION=f'Bearer {self.token_a}',
        )
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        page = create_res.json()['page']
        self.assertEqual(page['title'], 'Project Roadmap')
        self.assertIsNone(page['icon'])
        self.assertEqual(page['userId'], self.user_a_id)

        search_res = self.client.get(
            '/api/pages?search=roadmap',
            HTTP_AUTHORIZATION=f'Bearer {self.token_a}',
        )
        self.assertEqual(search_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(search_res.json()['pages']), 1)

        # User B cannot see or update User A's page
        other_patch = self.client.patch(
            f"/api/pages/{page['_id']}",
            {'title': 'Hacked'},
            format='json',
            HTTP_AUTHORIZATION=f'Bearer {self.token_b}',
        )
        self.assertEqual(other_patch.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(other_patch.json()['error']['code'], 'PAGE_NOT_FOUND')

    def test_update_page_validation_and_self_parent_guard(self):
        page_res = self.client.post(
            '/api/pages',
            {'title': 'Note 1'},
            format='json',
            HTTP_AUTHORIZATION=f'Bearer {self.token_a}',
        )
        page_id = page_res.json()['page']['_id']

        empty_res = self.client.patch(
            f'/api/pages/{page_id}',
            {},
            format='json',
            HTTP_AUTHORIZATION=f'Bearer {self.token_a}',
        )
        self.assertEqual(empty_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(empty_res.json()['error']['code'], 'VALIDATION_ERROR')

        self_parent_res = self.client.patch(
            f'/api/pages/{page_id}',
            {'parentPageId': page_id},
            format='json',
            HTTP_AUTHORIZATION=f'Bearer {self.token_a}',
        )
        self.assertEqual(self_parent_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self_parent_res.json()['error']['code'], 'INVALID_PARENT_PAGE')

    def test_recursive_archive_and_permanent_delete(self):
        root_res = self.client.post(
            '/api/pages',
            {'title': 'Root'},
            format='json',
            HTTP_AUTHORIZATION=f'Bearer {self.token_a}',
        )
        root_id = root_res.json()['page']['_id']

        child_res = self.client.post(
            '/api/pages',
            {'title': 'Child', 'parentPageId': root_id},
            format='json',
            HTTP_AUTHORIZATION=f'Bearer {self.token_a}',
        )
        child_id = child_res.json()['page']['_id']

        grandchild_res = self.client.post(
            '/api/pages',
            {'title': 'Grandchild', 'parentPageId': child_id},
            format='json',
            HTTP_AUTHORIZATION=f'Bearer {self.token_a}',
        )
        grandchild_id = grandchild_res.json()['page']['_id']

        # Soft archive root -> archives root, child, and grandchild
        archive_res = self.client.delete(
            f'/api/pages/{root_id}',
            HTTP_AUTHORIZATION=f'Bearer {self.token_a}',
        )
        self.assertEqual(archive_res.status_code, status.HTTP_200_OK)
        archive_data = archive_res.json()
        self.assertFalse(archive_data['deleted'])
        self.assertCountEqual(archive_data['archivedPageIds'], [root_id, child_id, grandchild_id])

        # Default list hides archived pages; includeArchived=true shows them
        active_list = self.client.get('/api/pages', HTTP_AUTHORIZATION=f'Bearer {self.token_a}')
        self.assertEqual(len(active_list.json()['pages']), 1)  # only the welcome page
        all_list = self.client.get(
            '/api/pages?includeArchived=true',
            HTTP_AUTHORIZATION=f'Bearer {self.token_a}',
        )
        self.assertEqual(len(all_list.json()['pages']), 4)

        # Permanent delete removes all 3 pages from DB
        perm_res = self.client.delete(
            f'/api/pages/{root_id}?permanent=true',
            HTTP_AUTHORIZATION=f'Bearer {self.token_a}',
        )
        self.assertEqual(perm_res.status_code, status.HTTP_200_OK)
        self.assertTrue(perm_res.json()['deleted'])
        self.assertCountEqual(perm_res.json()['deletedPageIds'], [root_id, child_id, grandchild_id])
        self.assertFalse(Page.objects.filter(id__in=[root_id, child_id, grandchild_id]).exists())


class BlockEndpointsTests(APITestCase):
    def setUp(self):
        res_a = self.client.post(
            '/api/auth/register',
            {'email': 'block-a@example.com', 'password': 'Password123!', 'name': 'Alpha'},
            format='json',
        )
        self.token_a = res_a.json()['token']

        res_b = self.client.post(
            '/api/auth/register',
            {'email': 'block-b@example.com', 'password': 'Password123!', 'name': 'Beta'},
            format='json',
        )
        self.token_b = res_b.json()['token']

    def test_register_and_create_page_seed_blocks(self):
        list_res = self.client.get('/api/pages', HTTP_AUTHORIZATION=f'Bearer {self.token_a}')
        welcome_page_id = list_res.json()['pages'][0]['_id']

        blocks_res = self.client.get(
            f'/api/pages/{welcome_page_id}/blocks',
            HTTP_AUTHORIZATION=f'Bearer {self.token_a}',
        )
        self.assertEqual(blocks_res.status_code, status.HTTP_200_OK)
        blocks = blocks_res.json()['blocks']
        self.assertEqual(len(blocks), 2)
        self.assertEqual(blocks[0]['type'], 'h1')
        self.assertEqual(blocks[1]['type'], 'paragraph')

        create_res = self.client.post(
            '/api/pages',
            {'title': 'Fresh Page'},
            format='json',
            HTTP_AUTHORIZATION=f'Bearer {self.token_a}',
        )
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(len(create_res.json()['blocks']), 1)
        self.assertEqual(create_res.json()['blocks'][0]['type'], 'paragraph')

    def test_batch_sync_upsert_subtree_delete_and_ownership_conflict(self):
        page_res = self.client.post(
            '/api/pages',
            {'title': 'Batch Page'},
            format='json',
            HTTP_AUTHORIZATION=f'Bearer {self.token_a}',
        )
        page_id = page_res.json()['page']['_id']

        batch_res = self.client.post(
            '/api/blocks/batch',
            {
                'pageId': page_id,
                'upserts': [
                    {
                        '_id': 'blk-root',
                        'parentId': None,
                        'type': 'to_do',
                        'properties': {'text': 'Parent todo', 'checked': False, 'customTag': 'keep-me'},
                        'children': ['blk-child'],
                        'order': 0,
                    },
                    {
                        '_id': 'blk-child',
                        'parentId': 'blk-root',
                        'type': 'bulleted_list',
                        'properties': {'text': 'Child item'},
                        'children': [],
                        'order': 0,
                    },
                ],
                'deletes': [],
            },
            format='json',
            HTTP_AUTHORIZATION=f'Bearer {self.token_a}',
        )
        self.assertEqual(batch_res.status_code, status.HTTP_200_OK)
        synced_ids = {b['_id']: b for b in batch_res.json()['blocks']}
        self.assertIn('blk-root', synced_ids)
        self.assertIn('blk-child', synced_ids)
        self.assertEqual(synced_ids['blk-root']['properties']['customTag'], 'keep-me')

        # User B trying to claim User A's block ID gets 403 BLOCK_OWNERSHIP_CONFLICT
        page_b = self.client.post(
            '/api/pages',
            {'title': 'Page B'},
            format='json',
            HTTP_AUTHORIZATION=f'Bearer {self.token_b}',
        ).json()['page']['_id']
        conflict_res = self.client.post(
            '/api/blocks/batch',
            {
                'pageId': page_b,
                'upserts': [
                    {
                        '_id': 'blk-root',
                        'type': 'paragraph',
                        'properties': {'text': 'Steal'},
                        'order': 0,
                    }
                ],
            },
            format='json',
            HTTP_AUTHORIZATION=f'Bearer {self.token_b}',
        )
        self.assertEqual(conflict_res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(conflict_res.json()['error']['code'], 'BLOCK_OWNERSHIP_CONFLICT')

        # Deleting blk-root via batch cascades to blk-child
        del_res = self.client.post(
            '/api/blocks/batch',
            {'pageId': page_id, 'upserts': [], 'deletes': ['blk-root']},
            format='json',
            HTTP_AUTHORIZATION=f'Bearer {self.token_a}',
        )
        self.assertEqual(del_res.status_code, status.HTTP_200_OK)
        remaining_ids = [b['_id'] for b in del_res.json()['blocks']]
        self.assertNotIn('blk-root', remaining_ids)
        self.assertNotIn('blk-child', remaining_ids)

    def test_patch_merges_properties_and_delete_pulls_from_parent(self):
        page_id = self.client.post(
            '/api/pages',
            {'title': 'Single Block Ops'},
            format='json',
            HTTP_AUTHORIZATION=f'Bearer {self.token_a}',
        ).json()['page']['_id']

        self.client.post(
            '/api/blocks/batch',
            {
                'pageId': page_id,
                'upserts': [
                    {
                        '_id': 'p1',
                        'type': 'to_do',
                        'properties': {'text': 'Buy milk', 'checked': False},
                        'children': ['c1'],
                        'order': 0,
                    },
                    {
                        '_id': 'c1',
                        'parentId': 'p1',
                        'type': 'paragraph',
                        'properties': {'text': '2% organic'},
                        'children': [],
                        'order': 0,
                    },
                ],
            },
            format='json',
            HTTP_AUTHORIZATION=f'Bearer {self.token_a}',
        )

        # PATCH only checked=True -> preserves text='Buy milk'
        patch_res = self.client.patch(
            '/api/blocks/p1',
            {'properties': {'checked': True}},
            format='json',
            HTTP_AUTHORIZATION=f'Bearer {self.token_a}',
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        props = patch_res.json()['block']['properties']
        self.assertTrue(props['checked'])
        self.assertEqual(props['text'], 'Buy milk')

        # DELETE c1 -> removes c1 and pulls 'c1' out of p1.children
        del_res = self.client.delete(
            '/api/blocks/c1',
            HTTP_AUTHORIZATION=f'Bearer {self.token_a}',
        )
        self.assertEqual(del_res.status_code, status.HTTP_200_OK)
        self.assertEqual(del_res.json()['deletedIds'], ['c1'])
        p1 = Block.objects.get(id='p1')
        self.assertEqual(p1.children, [])


class ShareEndpointsTests(APITestCase):
    def setUp(self):
        owner_res = self.client.post(
            '/api/auth/register',
            {'email': 'owner@example.com', 'password': 'Password123!', 'name': 'Owner'},
            format='json',
        )
        self.owner_token = owner_res.json()['token']

        guest_res = self.client.post(
            '/api/auth/register',
            {'email': 'guest@example.com', 'password': 'Password123!', 'name': 'Guest'},
            format='json',
        )
        self.guest_token = guest_res.json()['token']
        self.guest_id = guest_res.json()['user']['_id']

        stranger_res = self.client.post(
            '/api/auth/register',
            {'email': 'stranger@example.com', 'password': 'Password123!', 'name': 'Stranger'},
            format='json',
        )
        self.stranger_token = stranger_res.json()['token']

        page_res = self.client.post(
            '/api/pages',
            {'title': 'Shared Spec'},
            format='json',
            HTTP_AUTHORIZATION=f'Bearer {self.owner_token}',
        )
        self.page_id = page_res.json()['page']['_id']

    def test_invite_recipient_promotes_to_restricted_and_shared_with_me(self):
        # Cannot share with self
        self_res = self.client.patch(
            f'/api/pages/{self.page_id}/share',
            {'addRecipient': 'owner@example.com'},
            format='json',
            HTTP_AUTHORIZATION=f'Bearer {self.owner_token}',
        )
        self.assertEqual(self_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self_res.json()['error']['code'], 'CANNOT_SHARE_WITH_SELF')

        # Add guest by email -> promotes private -> restricted and generates token
        share_res = self.client.patch(
            f'/api/pages/{self.page_id}/share',
            {'addRecipient': 'guest@example.com'},
            format='json',
            HTTP_AUTHORIZATION=f'Bearer {self.owner_token}',
        )
        self.assertEqual(share_res.status_code, status.HTTP_200_OK)
        share_data = share_res.json()
        self.assertEqual(share_data['shareMode'], 'restricted')
        self.assertIsNotNone(share_data['shareToken'])
        self.assertEqual(len(share_data['sharedWith']), 1)
        self.assertEqual(share_data['sharedWith'][0]['email'], 'guest@example.com')

        # Guest sees page in /api/shared-with-me with owner info
        list_res = self.client.get(
            '/api/shared-with-me',
            HTTP_AUTHORIZATION=f'Bearer {self.guest_token}',
        )
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        pages = list_res.json()['pages']
        self.assertEqual(len(pages), 1)
        self.assertEqual(pages[0]['_id'], self.page_id)
        self.assertEqual(pages[0]['owner']['email'], 'owner@example.com')

        # Guest can view blocks without userId; stranger gets 403
        guest_blocks = self.client.get(
            f'/api/shared-pages/{self.page_id}/blocks',
            HTTP_AUTHORIZATION=f'Bearer {self.guest_token}',
        )
        self.assertEqual(guest_blocks.status_code, status.HTTP_200_OK)
        self.assertEqual(guest_blocks.json()['permission'], 'view')
        self.assertNotIn('userId', guest_blocks.json()['blocks'][0])

        stranger_blocks = self.client.get(
            f'/api/shared-pages/{self.page_id}/blocks',
            HTTP_AUTHORIZATION=f'Bearer {self.stranger_token}',
        )
        self.assertEqual(stranger_blocks.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(stranger_blocks.json()['error']['code'], 'SHARED_ACCESS_DENIED')

    def test_share_by_token_restricted_vs_public_and_optional_auth(self):
        share_res = self.client.patch(
            f'/api/pages/{self.page_id}/share',
            {'addRecipient': self.guest_id},
            format='json',
            HTTP_AUTHORIZATION=f'Bearer {self.owner_token}',
        )
        token = share_res.json()['shareToken']

        # Restricted without auth (or with bogus token) -> 401 AUTH_REQUIRED_FOR_SHARED_PAGE
        anon_res = self.client.get(f'/api/share/{token}')
        self.assertEqual(anon_res.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(anon_res.json()['error']['code'], 'AUTH_REQUIRED_FOR_SHARED_PAGE')

        bad_jwt_res = self.client.get(
            f'/api/share/{token}',
            HTTP_AUTHORIZATION='Bearer bogus.jwt.token',
        )
        self.assertEqual(bad_jwt_res.status_code, status.HTTP_401_UNAUTHORIZED)

        # Stranger -> 403; Guest -> 200 view
        stranger_res = self.client.get(
            f'/api/share/{token}',
            HTTP_AUTHORIZATION=f'Bearer {self.stranger_token}',
        )
        self.assertEqual(stranger_res.status_code, status.HTTP_403_FORBIDDEN)

        guest_res = self.client.get(
            f'/api/share/{token}',
            HTTP_AUTHORIZATION=f'Bearer {self.guest_token}',
        )
        self.assertEqual(guest_res.status_code, status.HTTP_200_OK)
        self.assertEqual(guest_res.json()['permission'], 'view')

        # Switch to public & regenerate token
        pub_res = self.client.patch(
            f'/api/pages/{self.page_id}/share',
            {'shareMode': 'public', 'regenerateToken': True},
            format='json',
            HTTP_AUTHORIZATION=f'Bearer {self.owner_token}',
        )
        new_token = pub_res.json()['shareToken']
        self.assertNotEqual(new_token, token)

        # Public allows anonymous (and even invalid optional JWT) -> 200 view; owner -> 200 owner
        anon_pub = self.client.get(
            f'/api/share/{new_token}',
            HTTP_AUTHORIZATION='Bearer expired.or.bad',
        )
        self.assertEqual(anon_pub.status_code, status.HTTP_200_OK)
        self.assertEqual(anon_pub.json()['permission'], 'view')

        owner_pub = self.client.get(
            f'/api/share/{new_token}',
            HTTP_AUTHORIZATION=f'Bearer {self.owner_token}',
        )
        self.assertEqual(owner_pub.status_code, status.HTTP_200_OK)
        self.assertEqual(owner_pub.json()['permission'], 'owner')


class UploadAndCleanupTests(APITestCase):
    def setUp(self):
        res = self.client.post(
            '/api/auth/register',
            {'email': 'uploader@example.com', 'password': 'Password123!', 'name': 'Uploader'},
            format='json',
        )
        self.token = res.json()['token']

    def test_upload_validation_errors(self):
        no_file = self.client.post(
            '/api/uploads/image',
            {},
            HTTP_AUTHORIZATION=f'Bearer {self.token}',
        )
        self.assertEqual(no_file.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(no_file.json()['error']['code'], 'NO_FILE_UPLOADED')

        bad_mime = self.client.post(
            '/api/uploads/image',
            {'file': SimpleUploadedFile('notes.txt', b'hello', content_type='text/plain')},
            HTTP_AUTHORIZATION=f'Bearer {self.token}',
        )
        self.assertEqual(bad_mime.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(bad_mime.json()['error']['code'], 'INVALID_IMAGE_TYPE')

        with override_settings(MAX_IMAGE_SIZE_MB=0.00001):
            too_big = self.client.post(
                '/api/uploads/image',
                {'file': SimpleUploadedFile('big.png', b'x' * 200, content_type='image/png')},
                HTTP_AUTHORIZATION=f'Bearer {self.token}',
            )
        self.assertEqual(too_big.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(too_big.json()['error']['code'], 'UPLOAD_ERROR')

    def test_local_upload_static_serve_and_orphan_cleanup(self):
        png_bytes = b'\x89PNG\r\n\x1a\nfake-png-content'
        with tempfile.TemporaryDirectory() as tmpdir:
            with override_settings(STORAGE_PROVIDER='local', UPLOAD_DIR=Path(tmpdir)):
                upload_res = self.client.post(
                    '/api/uploads/image',
                    {'file': SimpleUploadedFile('pic.png', png_bytes, content_type='image/png')},
                    HTTP_AUTHORIZATION=f'Bearer {self.token}',
                )
                self.assertEqual(upload_res.status_code, status.HTTP_201_CREATED)
                uploaded = upload_res.json()
                self.assertEqual(uploaded['storageProvider'], 'local')
                self.assertTrue(uploaded['url'].startswith('/uploads/'))

                saved_file = Path(tmpdir) / uploaded['filename']
                self.assertTrue(saved_file.exists())

                # Static /uploads/<filename> serves the file back
                serve_res = self.client.get(uploaded['url'])
                self.assertEqual(serve_res.status_code, status.HTTP_200_OK)
                self.assertEqual(b''.join(serve_res.streaming_content), png_bytes)

                # Reference the same URL on BOTH a page cover and an image block
                page_res = self.client.post(
                    '/api/pages',
                    {'title': 'Image Page', 'coverUrl': uploaded['url']},
                    format='json',
                    HTTP_AUTHORIZATION=f'Bearer {self.token}',
                )
                page_id = page_res.json()['page']['_id']

                self.client.post(
                    '/api/blocks/batch',
                    {
                        'pageId': page_id,
                        'upserts': [
                            {
                                '_id': 'img-blk-1',
                                'type': 'image',
                                'properties': {'url': uploaded['url'], 'alt': 'sample'},
                                'order': 1,
                            }
                        ],
                    },
                    format='json',
                    HTTP_AUTHORIZATION=f'Bearer {self.token}',
                )

                # Deleting the block while coverUrl still references it keeps file on disk
                del_blk = self.client.delete(
                    '/api/blocks/img-blk-1',
                    HTTP_AUTHORIZATION=f'Bearer {self.token}',
                )
                self.assertEqual(del_blk.status_code, status.HTTP_200_OK)
                self.assertEqual(del_blk.json()['deletedAssets'], [])
                self.assertTrue(saved_file.exists())

                # Clearing coverUrl removes the last reference -> orphan file deleted
                patch_page = self.client.patch(
                    f'/api/pages/{page_id}',
                    {'coverUrl': None},
                    format='json',
                    HTTP_AUTHORIZATION=f'Bearer {self.token}',
                )
                self.assertEqual(patch_page.status_code, status.HTTP_200_OK)
                self.assertFalse(saved_file.exists())

    def test_extract_cloudinary_public_id(self):
        url = 'https://res.cloudinary.com/demo/image/upload/v1795869259/notes-app/sample.png'
        self.assertEqual(extract_cloudinary_public_id(url), 'notes-app/sample')
        self.assertIsNone(extract_cloudinary_public_id('/uploads/local.png'))
